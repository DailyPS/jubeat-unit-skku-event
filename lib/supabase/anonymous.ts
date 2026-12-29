import { createClient } from './client'

/**
 * Reuse the anonymous session for this browser, or create one when a visitor
 * submits their nickname for the first time.
 */
export async function ensureAnonymousSession() {
  const supabase = createClient()
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
  if (sessionError) throw sessionError

  if (sessionData.session?.user) {
    return { supabase, user: sessionData.session.user }
  }

  const { data, error } = await supabase.auth.signInAnonymously()
  if (error) throw error
  if (!data.user) throw new Error('익명 사용자 세션을 만들지 못했습니다.')

  return { supabase, user: data.user }
}
