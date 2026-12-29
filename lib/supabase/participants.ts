'use client'

import { createClient } from './client'
import { ensureAnonymousSession } from './anonymous'
import { getParticipantErrorMessage, getSupabaseErrorInfo } from './errors'

export type ParticipantProfile = {
  id: string
  auth_user_id: string
  nickname: string
  created_at: string
  updated_at: string
}

const PROFILE_COLUMNS = 'id, auth_user_id, nickname, created_at, updated_at'

function readableError(error: unknown): Error {
  const info = getSupabaseErrorInfo(error)
  const message = getParticipantErrorMessage(error)
  const normalized = new Error(message)
  normalized.name = info.name || 'SupabaseError'
  Object.assign(normalized, {
    code: info.code,
    status: info.status,
    details: info.details,
    hint: info.hint,
  })
  return normalized
}

/** Return the participant profile associated with the current browser session. */
export async function loadCurrentParticipant(): Promise<ParticipantProfile | null> {
  try {
    const supabase = createClient()
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
    if (sessionError) throw sessionError

    const user = sessionData.session?.user
    if (!user) return null

    const { data, error } = await supabase
      .from('participants')
      .select(PROFILE_COLUMNS)
      .eq('auth_user_id', user.id)
      .maybeSingle()

    if (error) throw error
    return data as ParticipantProfile | null
  } catch (error) {
    throw readableError(error)
  }
}

/**
 * Create a profile for a new anonymous user, or change the nickname on the
 * existing profile for this browser. The database's unique index is the
 * final authority for case-insensitive nickname uniqueness.
 */
export async function saveParticipantNickname(rawNickname: string): Promise<ParticipantProfile> {
  const nickname = rawNickname.trim()
  if (!nickname) throw new Error('닉네임을 입력해 주세요.')
  if (nickname.length > 16) throw new Error('닉네임은 16자 이하로 입력해 주세요.')

  try {
    const { supabase, user } = await ensureAnonymousSession()

    const { data: existing, error: lookupError } = await supabase
      .from('participants')
      .select(PROFILE_COLUMNS)
      .eq('auth_user_id', user.id)
      .maybeSingle()

    if (lookupError) throw lookupError

    if (existing) {
      const { data, error } = await supabase
        .from('participants')
        .update({ nickname, updated_at: new Date().toISOString() })
        .eq('id', existing.id)
        .select(PROFILE_COLUMNS)
        .single()

      if (error) throw error
      return data as ParticipantProfile
    }

    const { data, error } = await supabase
      .from('participants')
      .insert({ auth_user_id: user.id, nickname })
      .select(PROFILE_COLUMNS)
      .single()

    if (error) throw error
    return data as ParticipantProfile
  } catch (error) {
    throw readableError(error)
  }
}
