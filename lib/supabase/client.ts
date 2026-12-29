import { createBrowserClient } from '@supabase/ssr'

let browserClient: ReturnType<typeof createBrowserClient> | undefined

/** Create the Supabase client used by Client Components and browser-side actions. */
export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

  if (!url || !publishableKey) {
    throw new Error(
      'Supabase 환경변수가 없습니다. 프로젝트 루트에 .env.local을 만들고 NEXT_PUBLIC_SUPABASE_URL 및 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY를 설정하세요.',
    )
  }

  browserClient ??= createBrowserClient(url, publishableKey)
  return browserClient
}
