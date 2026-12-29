import { createClient } from './client'

function isInvalidStoredSession(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false

  const value = error as { status?: unknown; code?: unknown; name?: unknown; message?: unknown }
  const code = typeof value.code === 'string' ? value.code.toLowerCase() : ''
  const name = typeof value.name === 'string' ? value.name : ''
  const message = typeof value.message === 'string' ? value.message.toLowerCase() : ''

  // Use Auth's stable error codes where available. Do not discard a session
  // merely because of a generic network or server error.
  if ([
    'user_not_found',
    'session_not_found',
    'refresh_token_not_found',
    'invalid_token',
    'bad_jwt',
    'token_expired',
  ].includes(code)) return true

  if (name === 'AuthSessionMissingError') return true
  return message.includes('user not found') || message.includes('session not found')
}

/**
 * Reuse a valid anonymous session for this browser. If an administrator has
 * deleted the account, clear only this browser's stale local session and issue
 * a fresh anonymous account before creating another participant profile.
 */
export async function ensureAnonymousSession() {
  const supabase = createClient()
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
  if (sessionError) throw sessionError

  if (sessionData.session?.user) {
    const { data: userData, error: userError } = await supabase.auth.getUser()
    if (!userError && userData.user) {
      return { supabase, user: userData.user }
    }

    if (userError && !isInvalidStoredSession(userError)) {
      // Do not discard a potentially valid session during a transient network/API failure.
      throw userError
    }

    const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' })
    if (signOutError) throw signOutError
  }

  const { data, error } = await supabase.auth.signInAnonymously()
  if (error) throw error
  if (!data.user) throw new Error('익명 사용자 세션을 만들지 못했습니다.')

  return { supabase, user: data.user }
}
