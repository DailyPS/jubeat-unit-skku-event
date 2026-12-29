import { NextResponse, type NextRequest } from 'next/server'
import { ADMIN_COOKIE_NAME, verifyAdminSessionToken } from '@/lib/admin/session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const authenticated = verifyAdminSessionToken(request.cookies.get(ADMIN_COOKIE_NAME)?.value)
  return NextResponse.json({ ok: true, authenticated }, { headers: { 'Cache-Control': 'no-store' } })
}
