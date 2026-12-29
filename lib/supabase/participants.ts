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
  is_anonymous: boolean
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

function normalizeNickname(rawNickname: string): string {
  return rawNickname.trim().toLowerCase()
}

/**
 * Supabase Auth requires an email or phone for password sign-in. Participants
 * only see their nickname, so derive a stable, non-deliverable email alias.
 * The server derives the exact same value when linking/updating credentials.
 */
async function participantIdentityEmail(rawNickname: string): Promise<string> {
  const nickname = normalizeNickname(rawNickname)
  if (!nickname) throw new Error('닉네임을 입력해 주세요.')
  if (!globalThis.crypto?.subtle) throw new Error('이 브라우저에서 안전한 로그인 처리를 사용할 수 없습니다. 최신 브라우저로 다시 시도해 주세요.')

  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(nickname),
  )
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `p-${hash.slice(0, 48)}@accounts.jubeat.invalid`
}

/** Return the participant profile associated with the current Supabase session. */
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
    if (!data) return null

    return {
      ...(data as Omit<ParticipantProfile, 'is_anonymous'>),
      is_anonymous: Boolean((user as typeof user & { is_anonymous?: boolean }).is_anonymous),
    }
  } catch (error) {
    throw readableError(error)
  }
}

/** Create a profile for a new anonymous user, or update the current user's profile. */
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
      return {
        ...(data as Omit<ParticipantProfile, 'is_anonymous'>),
        is_anonymous: Boolean((user as typeof user & { is_anonymous?: boolean }).is_anonymous),
      }
    }

    const { data, error } = await supabase
      .from('participants')
      .insert({ auth_user_id: user.id, nickname })
      .select(PROFILE_COLUMNS)
      .single()

    if (error) throw error
    return {
      ...(data as Omit<ParticipantProfile, 'is_anonymous'>),
      is_anonymous: Boolean((user as typeof user & { is_anonymous?: boolean }).is_anonymous),
    }
  } catch (error) {
    throw readableError(error)
  }
}

/** Link or update a participant's nickname + 8-digit PIN without changing its auth user ID. */
export async function setParticipantCredentials(
  rawNickname: string,
  pin: string,
): Promise<ParticipantProfile> {
  const nickname = rawNickname.trim()
  if (!nickname || nickname.length > 16) throw new Error('닉네임은 1~16자로 입력해 주세요.')
  if (!/^\d{6,8}$/.test(pin)) throw new Error('PIN은 숫자 6~8자리로 입력해 주세요.')

  const supabase = createClient()
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
  if (sessionError) throw readableError(sessionError)
  const accessToken = sessionData.session?.access_token
  if (!accessToken) throw new Error('참가자 세션이 없습니다. 기존 참가자 계정으로 다시 로그인해 주세요.')

  const response = await fetch('/api/participant/credentials', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ nickname, pin }),
    cache: 'no-store',
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(typeof result.message === 'string'
      ? result.message
      : `계정 연결에 실패했습니다. (HTTP ${response.status})`)
  }

  // Refresh the same user's session after the server converts an anonymous user
  // into a permanent password-based account.
  const { error: refreshError } = await supabase.auth.refreshSession()
  if (refreshError) {
    const email = await participantIdentityEmail(nickname)
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password: pin })
    if (signInError) {
      throw new Error('계정 연결은 저장됐지만 현재 브라우저의 로그인 갱신에 실패했습니다. 로그인 화면에서 닉네임과 PIN으로 다시 로그인해 주세요.')
    }
  }

  const participant = await loadCurrentParticipant()
  if (!participant) throw new Error('계정 연결은 완료됐지만 참가자 정보를 다시 불러오지 못했습니다. 새로고침 후 로그인해 주세요.')
  return participant
}

/** Sign in from any browser using the participant's nickname and PIN. */
export async function signInParticipantByNickname(
  rawNickname: string,
  pin: string,
): Promise<ParticipantProfile> {
  const nickname = rawNickname.trim()
  if (!nickname || nickname.length > 16) throw new Error('닉네임을 확인해 주세요.')
  if (!/^\d{6,8}$/.test(pin)) throw new Error('PIN은 숫자 6~8자리로 입력해 주세요.')

  try {
    const supabase = createClient()
    const email = await participantIdentityEmail(nickname)
    const { error } = await supabase.auth.signInWithPassword({ email, password: pin })
    if (error) {
      const status = (error as { status?: number }).status
      if (status === 429) throw new Error('로그인 시도가 많습니다. 잠시 후 다시 시도해 주세요.')
      throw new Error('닉네임 또는 PIN이 올바르지 않습니다. 다시 확인해 주세요.')
    }

    const participant = await loadCurrentParticipant()
    if (!participant) {
      await supabase.auth.signOut({ scope: 'local' })
      throw new Error('참가자 정보를 찾을 수 없습니다. 운영진에게 문의해 주세요.')
    }
    return participant
  } catch (error) {
    if (error instanceof Error && (
      error.message.includes('닉네임 또는 PIN')
      || error.message.includes('로그인 시도가')
      || error.message.includes('참가자 정보를 찾을 수 없습니다')
    )) throw error
    throw readableError(error)
  }
}
