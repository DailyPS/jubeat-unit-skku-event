import { createHash } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createAdminSupabaseClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function jsonError(message: string, status: number) {
  return NextResponse.json(
    { ok: false, message },
    { status, headers: { 'Cache-Control': 'no-store' } },
  )
}

function identityEmail(nickname: string): string {
  const normalized = nickname.trim().toLowerCase()
  const hash = createHash('sha256').update(normalized, 'utf8').digest('hex')
  return `p-${hash.slice(0, 48)}@accounts.jubeat.invalid`
}

export async function POST(request: NextRequest) {
  const authorization = request.headers.get('authorization') || ''
  const accessToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!accessToken) return jsonError('참가자 인증이 필요합니다. 새로고침 후 다시 시도해 주세요.', 401)

  let body: { nickname?: unknown; pin?: unknown }
  try {
    body = await request.json()
  } catch {
    return jsonError('입력 정보가 올바르지 않습니다.', 400)
  }

  if (typeof body.nickname !== 'string') return jsonError('닉네임을 입력해 주세요.', 400)
  const nickname = body.nickname.trim()
  if (!nickname || nickname.length > 16) return jsonError('닉네임은 1~16자로 입력해 주세요.', 400)
  if (typeof body.pin !== 'string' || !/^\d{6,8}$/.test(body.pin)) {
    return jsonError('PIN은 숫자 6~8자리로 설정해 주세요.', 400)
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !publishableKey) return jsonError('Supabase 공개 환경변수가 설정되지 않았습니다.', 500)

  try {
    // Verify the caller's own Supabase access token. The caller cannot submit
    // another participant's auth user ID to this endpoint.
    const verifier = createClient(url, publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    })
    const { data: authData, error: authError } = await verifier.auth.getUser(accessToken)
    const user = authData.user
    if (authError || !user) return jsonError('참가자 인증이 만료되었습니다. 다시 로그인해 주세요.', 401)

    const admin = createAdminSupabaseClient()
    const { data: participant, error: participantError } = await admin
      .from('participants')
      .select('id, auth_user_id, nickname')
      .eq('auth_user_id', user.id)
      .maybeSingle()

    if (participantError) throw participantError
    if (!participant) return jsonError('현재 로그인한 계정에 연결된 참가자 정보가 없습니다.', 404)

    // Match the database's case-insensitive unique nickname index before changing
    // either the profile or the Auth identity.
    const { data: otherParticipants, error: duplicateLookupError } = await admin
      .from('participants')
      .select('id, nickname')
      .neq('id', participant.id)
    if (duplicateLookupError) throw duplicateLookupError

    const normalizedNickname = nickname.toLowerCase()
    const duplicate = (otherParticipants || []).some((item) =>
      typeof item.nickname === 'string' && item.nickname.trim().toLowerCase() === normalizedNickname,
    )
    if (duplicate) return jsonError('이미 사용 중인 닉네임입니다. 다른 닉네임을 선택해 주세요.', 409)

    // Keep auth_user_id unchanged. Existing submissions, progress, and Storage
    // folder ownership therefore remain exactly as they are.
    const { error: profileUpdateError } = await admin
      .from('participants')
      .update({ nickname, updated_at: new Date().toISOString() })
      .eq('id', participant.id)
    if (profileUpdateError) {
      if (profileUpdateError.code === '23505') {
        return jsonError('이미 사용 중인 닉네임입니다. 다른 닉네임을 선택해 주세요.', 409)
      }
      throw profileUpdateError
    }

    const { error: authUpdateError } = await admin.auth.admin.updateUserById(user.id, {
      email: identityEmail(nickname),
      email_confirm: true,
      password: body.pin,
    })

    if (authUpdateError) {
      // Roll the visible nickname back if Auth could not accept the new identity.
      const { error: rollbackError } = await admin
        .from('participants')
        .update({ nickname: participant.nickname, updated_at: new Date().toISOString() })
        .eq('id', participant.id)
      if (rollbackError) {
        console.error('Participant nickname rollback failed after Auth update error:', rollbackError)
      }

      const authMessage = authUpdateError.message.toLowerCase()
      if (authMessage.includes('email') && (authMessage.includes('exists') || authMessage.includes('already'))) {
        return jsonError('이 닉네임으로 연결된 로그인 계정이 이미 있습니다. 운영진에게 문의해 주세요.', 409)
      }
      console.error('Participant Auth credential update failed:', authUpdateError)
      return jsonError('PIN 계정 연결에 실패했습니다. 기존 참가자 정보는 유지하도록 복구를 시도했습니다. 잠시 후 다시 시도해 주세요.', 500)
    }

    return NextResponse.json(
      { ok: true, nickname },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('Participant credential setup failed:', error)
    return jsonError('계정 정보를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.', 500)
  }
}
