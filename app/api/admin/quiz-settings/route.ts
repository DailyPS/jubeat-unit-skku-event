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

  try {
    const admin = createAdminSupabaseClient()
    const [stagesResult, keysResult] = await Promise.all([
      admin.from('stages').select('id, title, quiz_prompt, sort_order').order('sort_order', { ascending: true }),
      admin.from('stage_quiz_keys').select('stage_id, accepted_answers'),
    ])
    if (stagesResult.error) throw stagesResult.error
    if (keysResult.error) throw keysResult.error

    const keyMap = new Map((keysResult.data ?? []).map((row) => [Number(row.stage_id), Array.isArray(row.accepted_answers) ? row.accepted_answers : []]))
    return NextResponse.json({
      ok: true,
      stages: (stagesResult.data ?? []).map((stage) => ({
        id: Number(stage.id),
        title: stage.title,
        quizPrompt: stage.quiz_prompt ?? '',
        acceptedAnswers: keyMap.get(Number(stage.id)) ?? [],
      })),
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Admin quiz settings load error:', error)
    const message = error instanceof Error ? error.message : '퀴즈 설정을 불러오지 못했습니다.'
    return NextResponse.json({ ok: false, message }, { status: 500, headers: { 'Cache-Control': 'no-store' } })
  }
}

export async function POST(request: NextRequest) {
  if (!verifyAdminSessionToken(request.cookies.get(ADMIN_COOKIE_NAME)?.value)) return unauthorized()

  let body: { stageId?: unknown; quizPrompt?: unknown; acceptedAnswers?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, message: '요청 형식이 올바르지 않습니다.' }, { status: 400 })
  }

  const stageId = Number(body.stageId)
  const quizPrompt = typeof body.quizPrompt === 'string' ? body.quizPrompt.trim() : ''
  const acceptedAnswers = Array.isArray(body.acceptedAnswers)
    ? body.acceptedAnswers.filter((value): value is string => typeof value === 'string').map((value) => value.trim()).filter(Boolean)
    : []

  if (!Number.isInteger(stageId) || stageId < 1 || stageId > 4) {
    return NextResponse.json({ ok: false, message: '스테이지 번호가 올바르지 않습니다.' }, { status: 400 })
  }
  if (!quizPrompt || quizPrompt.length > 300) {
    return NextResponse.json({ ok: false, message: '퀴즈 문제를 1~300자 이내로 입력해 주세요.' }, { status: 400 })
  }
  if (acceptedAnswers.length > 12 || acceptedAnswers.some((answer) => answer.length > 120)) {
    return NextResponse.json({ ok: false, message: '정답은 최대 12개까지, 각 120자 이내로 등록할 수 있습니다.' }, { status: 400 })
  }
  const normalized = acceptedAnswers.map((answer) => answer.normalize('NFKC').toLocaleLowerCase('ko-KR').replace(/[\s·・,，.!?！？'"“”‘’「」『』:：;；\-–—_()[\]{}]/g, ''))
  if (new Set(normalized).size !== normalized.length) {
    return NextResponse.json({ ok: false, message: '중복되는 정답 표기가 있습니다.' }, { status: 400 })
  }

  try {
    const admin = createAdminSupabaseClient()
    const { data: stage, error: stageError } = await admin.from('stages').select('id').eq('id', stageId).maybeSingle()
    if (stageError) throw stageError
    if (!stage) return NextResponse.json({ ok: false, message: '해당 스테이지를 찾을 수 없습니다.' }, { status: 404 })

    const { error: updateStageError } = await admin
      .from('stages')
      .update({ quiz_prompt: quizPrompt, updated_at: new Date().toISOString() })
      .eq('id', stageId)
    if (updateStageError) throw updateStageError

    const { error: upsertError } = await admin
      .from('stage_quiz_keys')
      .upsert({ stage_id: stageId, accepted_answers: acceptedAnswers, updated_at: new Date().toISOString() }, { onConflict: 'stage_id' })
    if (upsertError) throw upsertError

    return NextResponse.json({ ok: true, stageId, quizPrompt, acceptedAnswersCount: acceptedAnswers.length }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Admin quiz settings save error:', error)
    const message = error instanceof Error ? error.message : '퀴즈 설정을 저장하지 못했습니다.'
    return NextResponse.json({ ok: false, message }, { status: 500, headers: { 'Cache-Control': 'no-store' } })
  }
}
