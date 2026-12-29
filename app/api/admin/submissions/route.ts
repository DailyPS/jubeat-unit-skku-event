import { NextResponse, type NextRequest } from 'next/server'
import { ADMIN_COOKIE_NAME, verifyAdminSessionToken } from '@/lib/admin/session'
import { createAdminSupabaseClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function unauthorized() {
  return NextResponse.json({ ok: false, message: '운영진 로그인이 필요합니다.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
}

export async function GET(request: NextRequest) {
  if (!verifyAdminSessionToken(request.cookies.get(ADMIN_COOKIE_NAME)?.value)) return unauthorized()

  const includeImages = request.nextUrl.searchParams.get('includeImages') !== 'false'

  try {
    const supabase = createAdminSupabaseClient()
    const [submissionResult, participantResult] = await Promise.all([
      supabase
        .from('submissions')
        .select('id, participant_id, mission_id, image_path, status, review_note, submitted_at, reviewed_at')
        .order('submitted_at', { ascending: false })
        .limit(300),
      supabase
        .from('participants')
        .select('id, nickname, created_at')
        .order('created_at', { ascending: false })
        .limit(500),
    ])

    if (submissionResult.error) throw submissionResult.error
    if (participantResult.error) throw participantResult.error

    const rows = submissionResult.data ?? []
    const participantRows = participantResult.data ?? []
    const missionIds = [...new Set(rows.map((row) => row.mission_id))]
    const stageIds = new Set<number>()

    const missionResult = missionIds.length
      ? await supabase.from('missions').select('id, title, stage_id').in('id', missionIds)
      : { data: [], error: null }
    if (missionResult.error) throw missionResult.error

    for (const mission of missionResult.data ?? []) stageIds.add(Number(mission.stage_id))
    const stagesResult = stageIds.size
      ? await supabase.from('stages').select('id, title').in('id', [...stageIds])
      : { data: [], error: null }
    if (stagesResult.error) throw stagesResult.error

    const participantMap = new Map(participantRows.map((row) => [row.id, row]))
    const missionMap = new Map((missionResult.data ?? []).map((row) => [row.id, row]))
    const stageMap = new Map((stagesResult.data ?? []).map((row) => [Number(row.id), row]))

    const items = await Promise.all(rows.map(async (row) => {
      let signedImageUrl: string | null = null
      if (includeImages && row.image_path) {
        const { data } = await supabase.storage
          .from('mission-evidence')
          .createSignedUrl(row.image_path, 10 * 60)
        signedImageUrl = data?.signedUrl ?? null
      }

      const participant = participantMap.get(row.participant_id)
      const mission = missionMap.get(row.mission_id)
      const stage = mission ? stageMap.get(Number(mission.stage_id)) : undefined

      return {
        id: row.id,
        participantId: row.participant_id,
        participantNickname: participant?.nickname ?? '알 수 없는 참가자',
        participantCreatedAt: participant?.created_at ?? null,
        missionId: row.mission_id,
        missionTitle: mission?.title ?? '삭제된 미션',
        stageId: mission ? Number(mission.stage_id) : null,
        stageTitle: stage?.title ?? '',
        imageUrl: signedImageUrl,
        hasImage: Boolean(row.image_path),
        status: row.status,
        reviewNote: row.review_note ?? '',
        submittedAt: row.submitted_at,
        reviewedAt: row.reviewed_at,
      }
    }))

    return NextResponse.json({
      ok: true,
      items,
      participants: participantRows.map((row) => ({ id: row.id, nickname: row.nickname, createdAt: row.created_at })),
      totals: {
        participants: participantRows.length,
        pending: rows.filter((row) => row.status === 'pending').length,
        approved: rows.filter((row) => row.status === 'approved').length,
        rejected: rows.filter((row) => row.status === 'rejected').length,
      },
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Admin submission list error:', error)
    const message = error instanceof Error ? error.message : '제출 목록을 불러오지 못했습니다.'
    return NextResponse.json({ ok: false, message }, { status: 500, headers: { 'Cache-Control': 'no-store' } })
  }
}
