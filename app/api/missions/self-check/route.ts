import { NextResponse } from 'next/server'
import { getAuthenticatedParticipant } from '@/lib/participant/authenticated'
import { createAdminSupabaseClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function errorResponse(message: string, status: number, code?: string) {
  return NextResponse.json({ ok: false, message, code }, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request) {
  let body: { missionId?: unknown }
  try {
    body = await request.json()
  } catch {
    return errorResponse('요청 형식이 올바르지 않습니다.', 400, 'INVALID_REQUEST')
  }
  const missionId = typeof body.missionId === 'string' ? body.missionId : ''
  if (!missionId) return errorResponse('미션 정보가 올바르지 않습니다.', 400, 'INVALID_MISSION')

  try {
    const identity = await getAuthenticatedParticipant()
    if (!identity) return errorResponse('참가자 인증이 만료되었습니다. 닉네임을 다시 등록해 주세요.', 401, 'UNAUTHENTICATED')
    const admin = createAdminSupabaseClient()

    const { data: mission, error: missionError } = await admin
      .from('missions')
      .select('id, stage_id, verification_type, is_active')
      .eq('id', missionId)
      .maybeSingle()
    if (missionError) throw missionError
    if (!mission || !mission.is_active || mission.verification_type !== 'self') {
      return errorResponse('직접 완료할 수 있는 활성 미션이 아닙니다.', 404, 'SELF_MISSION_NOT_FOUND')
    }

    const stageId = Number(mission.stage_id)
    if (stageId > 1) {
      const { data: previousCompletion, error: previousError } = await admin
        .from('stage_completions')
        .select('stage_id')
        .eq('participant_id', identity.participant.id)
        .eq('stage_id', stageId - 1)
        .maybeSingle()
      if (previousError) throw previousError
      if (!previousCompletion) return errorResponse('이전 스테이지를 먼저 클리어해 주세요.', 403, 'STAGE_LOCKED')
    }

    const { data: latest, error: latestError } = await admin
      .from('submissions')
      .select('id, status, submitted_at')
      .eq('participant_id', identity.participant.id)
      .eq('mission_id', missionId)
      .order('submitted_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (latestError) throw latestError

    if (latest?.status === 'approved') {
      return NextResponse.json({ ok: true, alreadyCompleted: true, missionId, submissionId: latest.id }, { headers: { 'Cache-Control': 'no-store' } })
    }
    if (latest?.status === 'pending') {
      return errorResponse('이미 처리 중인 제출 기록이 있습니다.', 409, 'MISSION_PENDING')
    }

    const now = new Date().toISOString()
    const { data: submission, error: insertError } = await admin
      .from('submissions')
      .insert({
        participant_id: identity.participant.id,
        mission_id: missionId,
        image_path: null,
        status: 'approved',
        review_note: null,
        submitted_at: now,
        reviewed_at: now,
      })
      .select('id, participant_id, mission_id, status, submitted_at, reviewed_at')
      .single()
    if (insertError) throw insertError

    return NextResponse.json({
      ok: true,
      alreadyCompleted: false,
      missionId,
      submission: {
        id: submission.id,
        participantId: submission.participant_id,
        missionId: submission.mission_id,
        status: submission.status,
        submittedAt: submission.submitted_at,
        reviewedAt: submission.reviewed_at,
      },
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Self-check mission error:', error)
    const message = error instanceof Error ? error.message : '미션 완료를 저장하지 못했습니다.'
    return errorResponse(message, 500, 'SELF_CHECK_FAILED')
  }
}
