import { NextResponse, type NextRequest } from 'next/server'
import { ADMIN_COOKIE_NAME, ADMIN_SESSION_MAX_AGE, createAdminSessionToken, verifyAdminPin } from '@/lib/admin/session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  if (!process.env.ADMIN_PIN || !process.env.ADMIN_SESSION_SECRET) {
    return NextResponse.json(
      { ok: false, message: '관리자 인증 환경변수가 설정되지 않았습니다. .env.local을 확인해 주세요.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  let body: { pin?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, message: '요청 형식이 올바르지 않습니다.' }, { status: 400 })
  }

  if (!verifyAdminPin(body.pin)) {
    return NextResponse.json({ ok: false, message: 'PIN이 올바르지 않습니다.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
  }

  let token: string
  try {
    token = createAdminSessionToken()
  } catch (error) {
    const message = error instanceof Error ? error.message : '관리자 세션을 생성하지 못했습니다.'
    return NextResponse.json({ ok: false, message }, { status: 503 })
  }

  const response = NextResponse.json({ ok: true, authenticated: true }, { headers: { 'Cache-Control': 'no-store' } })
  response.cookies.set({
    name: ADMIN_COOKIE_NAME,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: ADMIN_SESSION_MAX_AGE,
  })
  return response
}
