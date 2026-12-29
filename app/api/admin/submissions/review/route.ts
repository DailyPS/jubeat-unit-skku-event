import { NextResponse, type NextRequest } from 'next/server'
import { ADMIN_COOKIE_NAME, verifyAdminSessionToken } from '@/lib/admin/session'
import { createAdminSupabaseClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  if (!verifyAdminSessionToken(request.cookies.get(ADMIN_COOKIE_NAME)?.value)) {
    return NextResponse.json({ ok: false, message: '운영진 로그인이 필요합니다.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
  }

  let body: { submissionId?: unknown; status?: unknown; reviewNote?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, message: '요청 형식이 올바르지 않습니다.' }, { status: 400 })
  }

  const submissionId = typeof body.submissionId === 'string' ? body.submissionId : ''
  const status = body.status
  const reviewNote = typeof body.reviewNote === 'string' ? body.reviewNote.trim() : ''
  if (!submissionId || (status !== 'approved' && status !== 'rejected')) {
    return NextResponse.json({ ok: false, message: '제출물 ID 또는 검수 상태가 올바르지 않습니다.' }, { status: 400 })
  }
  if (status === 'rejected' && !reviewNote) {
    return NextResponse.json({ ok: false, message: '반려 사유를 입력해 주세요.' }, { status: 400 })
  }
  if (reviewNote.length > 500) {
    return NextResponse.json({ ok: false, message: '반려 사유는 500자 이하로 입력해 주세요.' }, { status: 400 })
  }

  try {
    const supabase = createAdminSupabaseClient()
    const { data, error } = await supabase
      .from('submissions')
      .update({
        status,
        review_note: status === 'rejected' ? reviewNote : null,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', submissionId)
      .eq('status', 'pending')
      .select('id, status, review_note, reviewed_at')
      .maybeSingle()

    if (error) throw error
    if (!data) {
      return NextResponse.json({ ok: false, message: '해당 제출물이 이미 처리되었거나 존재하지 않습니다. 목록을 새로고침해 주세요.' }, { status: 409 })
    }

    return NextResponse.json({
      ok: true,
      submission: {
        id: data.id,
        status: data.status,
        reviewNote: data.review_note ?? '',
        reviewedAt: data.reviewed_at,
      },
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Admin submission review error:', error)
    const message = error instanceof Error ? error.message : '검수 결과를 저장하지 못했습니다.'
    return NextResponse.json({ ok: false, message }, { status: 500, headers: { 'Cache-Control': 'no-store' } })
  }
}
