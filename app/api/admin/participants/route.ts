import { NextResponse, type NextRequest } from 'next/server'
import { ADMIN_COOKIE_NAME, verifyAdminSessionToken } from '@/lib/admin/session'
import { createAdminSupabaseClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const PAGE_SIZE = 1000
const MAX_PAGES = 20

type ParticipantRow = { id: string; nickname: string; created_at: string }
type StageRow = { id: number; title: string; sort_order: number }
type MissionRow = { id: string; stage_id: number; title: string; verification_type: 'photo' | 'self'; panel_position: number; sort_order: number }
type SubmissionRow = {
  id: string
  participant_id: string
  mission_id: string
  status: 'pending' | 'approved' | 'rejected'
  review_note: string | null
  submitted_at: string
  reviewed_at: string | null
}
type CompletionRow = { participant_id: string; stage_id: number; completed_at: string }

async function readAll<T>(
  loadPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = []
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE
    const { data, error } = await loadPage(from, from + PAGE_SIZE - 1)
    if (error) throw error
    const batch = data ?? []
    rows.push(...batch)
    if (batch.length < PAGE_SIZE) return rows
  }
  throw new Error(`운영 데이터가 ${PAGE_SIZE * MAX_PAGES}건을 초과했습니다. 페이지 단위 조회가 필요합니다.`)
}

function unauthorized() {
  return NextResponse.json(
    { ok: false, message: '운영진 로그인이 필요합니다.' },
    { status: 401, headers: { 'Cache-Control': 'no-store' } },
  )
}

export async function GET(request: NextRequest) {
  if (!verifyAdminSessionToken(request.cookies.get(ADMIN_COOKIE_NAME)?.value)) return unauthorized()

  try {
    const supabase = createAdminSupabaseClient()
    const [participants, stages, missions, submissions, completions] = await Promise.all([
      readAll<ParticipantRow>((from, to) => supabase
        .from('participants')
        .select('id, nickname, created_at')
        .order('created_at', { ascending: false })
        .range(from, to)),
      readAll<StageRow>((from, to) => supabase
        .from('stages')
        .select('id, title, sort_order')
        .order('sort_order', { ascending: true })
        .range(from, to)),
      readAll<MissionRow>((from, to) => supabase
        .from('missions')
        .select('id, stage_id, title, verification_type, panel_position, sort_order')
        .eq('is_active', true)
        .order('stage_id', { ascending: true })
        .order('sort_order', { ascending: true })
        .range(from, to)),
      readAll<SubmissionRow>((from, to) => supabase
        .from('submissions')
        .select('id, participant_id, mission_id, status, review_note, submitted_at, reviewed_at')
        .order('submitted_at', { ascending: false })
        .range(from, to)),
      readAll<CompletionRow>((from, to) => supabase
        .from('stage_completions')
        .select('participant_id, stage_id, completed_at')
        .order('completed_at', { ascending: false })
        .range(from, to)),
    ])

    const latestByParticipantMission = new Map<string, SubmissionRow>()
    // submissions are ordered newest-first, so the first row for each pair is authoritative.
    for (const submission of submissions) {
      const key = `${submission.participant_id}:${submission.mission_id}`
      if (!latestByParticipantMission.has(key)) latestByParticipantMission.set(key, submission)
    }

    const completionsByParticipant = new Map<string, Map<number, string>>()
    for (const completion of completions) {
      const byStage = completionsByParticipant.get(completion.participant_id) ?? new Map<number, string>()
      if (!byStage.has(Number(completion.stage_id))) byStage.set(Number(completion.stage_id), completion.completed_at)
      completionsByParticipant.set(completion.participant_id, byStage)
    }

    const missionsByStage = new Map<number, MissionRow[]>()
    for (const mission of missions) {
      const stageId = Number(mission.stage_id)
      const list = missionsByStage.get(stageId) ?? []
      list.push(mission)
      missionsByStage.set(stageId, list)
    }

    let totalApproved = 0
    let totalPending = 0
    let totalRejected = 0
    let totalCompletedStages = 0

    const participantSummaries = participants.map((participant) => {
      const completedMap = completionsByParticipant.get(participant.id) ?? new Map<number, string>()
      const completedStages = [...completedMap.keys()].sort((a, b) => a - b)
      const stageDetails = stages.map((stage) => {
        const stageMissions = missionsByStage.get(Number(stage.id)) ?? []
        const missionDetails = stageMissions.map((mission, index) => {
          const latest = latestByParticipantMission.get(`${participant.id}:${mission.id}`)
          const status = latest?.status ?? 'not_submitted'
          return {
            id: mission.id,
            number: index + 1,
            title: mission.title,
            verificationType: mission.verification_type,
            panelPosition: Number(mission.panel_position),
            status,
            reviewNote: latest?.review_note ?? '',
            submittedAt: latest?.submitted_at ?? null,
            reviewedAt: latest?.reviewed_at ?? null,
          }
        })
        const approved = missionDetails.filter((mission) => mission.status === 'approved').length
        const pending = missionDetails.filter((mission) => mission.status === 'pending').length
        const rejected = missionDetails.filter((mission) => mission.status === 'rejected').length
        return {
          id: Number(stage.id),
          title: stage.title,
          isCompleted: completedMap.has(Number(stage.id)),
          completedAt: completedMap.get(Number(stage.id)) ?? null,
          approved,
          pending,
          rejected,
          total: missionDetails.length,
          progressPercent: missionDetails.length ? Math.round((approved / missionDetails.length) * 100) : 0,
          missions: missionDetails,
        }
      })

      const approvedMissions = stageDetails.reduce((sum, stage) => sum + stage.approved, 0)
      const pendingMissions = stageDetails.reduce((sum, stage) => sum + stage.pending, 0)
      const rejectedMissions = stageDetails.reduce((sum, stage) => sum + stage.rejected, 0)
      const totalMissions = stageDetails.reduce((sum, stage) => sum + stage.total, 0)
      const completedStageCount = completedStages.length
      const activityDates = [
        participant.created_at,
        ...stageDetails.flatMap((stage) => stage.missions.flatMap((mission) => [mission.submittedAt, mission.reviewedAt])),
        ...[...completedMap.values()],
      ].filter((value): value is string => Boolean(value))
      const lastActivityAt = activityDates.sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? participant.created_at

      totalApproved += approvedMissions
      totalPending += pendingMissions
      totalRejected += rejectedMissions
      totalCompletedStages += completedStageCount

      return {
        id: participant.id,
        nickname: participant.nickname,
        createdAt: participant.created_at,
        lastActivityAt,
        completedStages,
        completedStageCount,
        totalStages: stages.length,
        approvedMissions,
        pendingMissions,
        rejectedMissions,
        totalMissions,
        missionProgressPercent: totalMissions ? Math.round((approvedMissions / totalMissions) * 100) : 0,
        stageProgressPercent: stages.length ? Math.round((completedStageCount / stages.length) * 100) : 0,
        stages: stageDetails,
      }
    })

    return NextResponse.json({
      ok: true,
      participants: participantSummaries,
      summary: {
        participants: participants.length,
        completedStages: totalCompletedStages,
        approvedMissions: totalApproved,
        pendingMissions: totalPending,
        rejectedMissions: totalRejected,
        activeMissions: missions.length,
        stages: stages.length,
      },
      generatedAt: new Date().toISOString(),
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Admin participant summary error:', error)
    const message = error instanceof Error ? error.message : '참가자 진행 현황을 불러오지 못했습니다.'
    return NextResponse.json({ ok: false, message }, { status: 500, headers: { 'Cache-Control': 'no-store' } })
  }
}
