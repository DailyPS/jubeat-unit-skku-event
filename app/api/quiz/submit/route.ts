import { NextResponse } from 'next/server'
import { getAuthenticatedParticipant } from '@/lib/participant/authenticated'
import { createAdminSupabaseClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function normalizeAnswer(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase('ko-KR')
    .replace(/[\s·・,，.!?！？'"“”‘’「」『』:：;；\-–—_()[\]{}]/g, '')
    .trim()
}

function jsonError(message: string, status: number, code?: string) {
  return NextResponse.json({ ok: false, message, code }, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request) {
  let body: { stageId?: unknown; answer?: unknown }
  try {
    body = await request.json()
  } catch {
    return jsonError('요청 형식이 올바르지 않습니다.', 400, 'INVALID_REQUEST')
  }

  const stageId = Number(body.stageId)
  const answer = typeof body.answer === 'string' ? body.answer.trim() : ''
  if (!Number.isInteger(stageId) || stageId < 1 || stageId > 4) {
    return jsonError('스테이지 정보가 올바르지 않습니다.', 400, 'INVALID_STAGE')
  }
  if (!answer || answer.length > 120) {
    return jsonError('정답을 1~120자 이내로 입력해 주세요.', 400, 'INVALID_ANSWER')
  }

  try {
    const identity = await getAuthenticatedParticipant()
    if (!identity) return jsonError('참가자 인증이 만료되었습니다. 닉네임을 다시 등록해 주세요.', 401, 'UNAUTHENTICATED')

    const admin = createAdminSupabaseClient()

    // A completed stage is idempotently accepted; it cannot be overwritten.
    const { data: existingCompletion, error: existingError } = await admin
      .from('stage_completions')
      .select('stage_id, completed_at')
      .eq('participant_id', identity.participant.id)
      .eq('stage_id', stageId)
      .maybeSingle()
    if (existingError) throw existingError
    if (existingCompletion) {
      const { data: allCompletions, error: allError } = await admin
        .from('stage_completions')
        .select('stage_id')
        .eq('participant_id', identity.participant.id)
        .order('stage_id', { ascending: true })
      if (allError) throw allError
      return NextResponse.json({
        ok: true,
        alreadyCompleted: true,
        completedStages: (allCompletions ?? []).map((row) => Number(row.stage_id)),
      }, { headers: { 'Cache-Control': 'no-store' } })
    }

    // Enforce sequential stage unlocking on the server, not only in the UI.
    if (stageId > 1) {
      const { data: previousCompletion, error: previousError } = await admin
        .from('stage_completions')
        .select('stage_id')
        .eq('participant_id', identity.participant.id)
        .eq('stage_id', stageId - 1)
        .maybeSingle()
      if (previousError) throw previousError
      if (!previousCompletion) return jsonError('이전 스테이지를 먼저 클리어해 주세요.', 403, 'STAGE_LOCKED')
    }

    const { data: missions, error: missionsError } = await admin
      .from('missions')
      .select('id')
      .eq('stage_id', stageId)
      .eq('is_active', true)
    if (missionsError) throw missionsError
    if (!missions?.length) return jsonError('이 스테이지에 활성화된 미션이 없습니다. 운영진에게 문의해 주세요.', 409, 'NO_ACTIVE_MISSIONS')

    const missionIds = missions.map((mission) => mission.id)
    const { data: submissions, error: submissionsError } = await admin
      .from('submissions')
      .select('mission_id, status, submitted_at')
      .eq('participant_id', identity.participant.id)
      .in('mission_id', missionIds)
      .order('submitted_at', { ascending: false })
    if (submissionsError) throw submissionsError

    const latestByMission = new Map<string, string>()
    for (const submission of submissions ?? []) {
      if (!latestByMission.has(submission.mission_id)) latestByMission.set(submission.mission_id, submission.status)
    }
    const unapprovedCount = missionIds.filter((missionId) => latestByMission.get(missionId) !== 'approved').length
    if (unapprovedCount > 0) {
      return jsonError(`아직 승인되지 않은 미션이 ${unapprovedCount}개 있어요. 모든 미션이 승인된 뒤 퀴즈에 도전할 수 있습니다.`, 409, 'MISSIONS_NOT_APPROVED')
    }

    const { data: quizKey, error: quizKeyError } = await admin
      .from('stage_quiz_keys')
      .select('accepted_answers')
      .eq('stage_id', stageId)
      .maybeSingle()
    if (quizKeyError) throw quizKeyError

    const acceptedAnswers = Array.isArray(quizKey?.accepted_answers)
      ? quizKey.accepted_answers.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : []
    if (!acceptedAnswers.length) {
      return jsonError('이 스테이지의 퀴즈 정답이 아직 설정되지 않았습니다. 운영진에게 문의해 주세요.', 409, 'QUIZ_NOT_CONFIGURED')
    }

    const normalizedAnswer = normalizeAnswer(answer)
    const isCorrect = acceptedAnswers.some((accepted) => normalizeAnswer(accepted) === normalizedAnswer)
    if (!isCorrect) return jsonError('아쉽지만 정답이 아닙니다. 다시 생각해 보세요!', 422, 'INCORRECT_ANSWER')

    const { error: insertError } = await admin
      .from('stage_completions')
      .insert({ participant_id: identity.participant.id, stage_id: stageId })
    if (insertError && insertError.code !== '23505') throw insertError

    const { data: allCompletions, error: allError } = await admin
      .from('stage_completions')
      .select('stage_id')
      .eq('participant_id', identity.participant.id)
      .order('stage_id', { ascending: true })
    if (allError) throw allError

    return NextResponse.json({
      ok: true,
      alreadyCompleted: false,
      completedStages: (allCompletions ?? []).map((row) => Number(row.stage_id)),
      completedStage: stageId,
      nextStage: stageId < 4 ? stageId + 1 : null,
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Quiz submission error:', error)
    const message = error instanceof Error ? error.message : '정답을 확인하지 못했습니다.'
    return jsonError(message, 500, 'QUIZ_SUBMIT_FAILED')
  }
}
