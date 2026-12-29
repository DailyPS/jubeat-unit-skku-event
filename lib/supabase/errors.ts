export type SupabaseErrorInfo = {
  name?: string
  message: string
  code?: string
  status?: number
  details?: string
  hint?: string
}

/** Supabase REST errors are often plain objects rather than Error instances. */
export function getSupabaseErrorInfo(error: unknown): SupabaseErrorInfo {
  if (error instanceof Error) {
    const candidate = error as Error & {
      code?: string
      status?: number
      details?: string
      hint?: string
    }
    return {
      name: candidate.name,
      message: candidate.message || '알 수 없는 오류가 발생했습니다.',
      code: candidate.code,
      status: candidate.status,
      details: candidate.details,
      hint: candidate.hint,
    }
  }

  if (error && typeof error === 'object') {
    const value = error as Record<string, unknown>
    const pickString = (key: string) => typeof value[key] === 'string' ? value[key] as string : undefined
    const status = typeof value.status === 'number' ? value.status : undefined
    return {
      name: pickString('name'),
      message: pickString('message') || pickString('msg') || pickString('error_description') || 'Supabase가 상세 오류 메시지를 반환하지 않았습니다.',
      code: pickString('code') || pickString('error_code'),
      status,
      details: pickString('details'),
      hint: pickString('hint'),
    }
  }

  return { message: typeof error === 'string' ? error : '알 수 없는 오류가 발생했습니다.' }
}

export function getParticipantErrorMessage(error: unknown): string {
  const info = getSupabaseErrorInfo(error)
  const code = info.code?.toLowerCase()
  const raw = info.message.toLowerCase()

  if (code === 'anonymous_provider_disabled' || raw.includes('anonymous sign-ins are disabled') || raw.includes('anonymous provider is disabled')) {
    return 'Supabase 익명 로그인이 비활성화되어 있습니다. Dashboard → Authentication → Sign In / Providers에서 Anonymous Sign-Ins를 활성화해 주세요.'
  }
  if (code === '42501' || raw.includes('row-level security') || raw.includes('permission denied')) {
    return `참가자 등록 권한이 거부되었습니다(RLS). participants 테이블의 익명 사용자 INSERT 정책을 확인해 주세요.${info.code ? ` 오류 코드: ${info.code}` : ''}`
  }
  if (code === '23505') {
    return '이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해 주세요.'
  }
  if (code === '23514') {
    return '닉네임 형식이 데이터베이스 조건과 맞지 않습니다. 공백을 제외하고 1~20자로 입력해 주세요.'
  }
  if (code === '42p01' || code === 'pgrst205') {
    return 'participants 테이블을 찾을 수 없습니다. 초기 데이터베이스 SQL이 올바른 Supabase 프로젝트에서 실행됐는지 확인해 주세요.'
  }
  if (code === 'invalid_api_key' || info.status === 401) {
    return 'Supabase API 키가 올바르지 않습니다. .env.local의 Project URL과 Publishable key를 확인하고 개발 서버를 재시작해 주세요.'
  }

  const extra = [info.code ? `코드: ${info.code}` : '', info.details ? `상세: ${info.details}` : '', info.hint ? `힌트: ${info.hint}` : ''].filter(Boolean).join(' · ')
  return extra ? `${info.message} (${extra})` : info.message
}
