import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return NextResponse.json(
      { ok: false, message: '.env.local에 Supabase URL과 Publishable key를 설정하세요.' },
      { status: 503 },
    )
  }

  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('event_settings')
      .select('title')
      .eq('id', 1)
      .maybeSingle()

    if (error) {
      return NextResponse.json(
        { ok: false, message: 'Supabase에는 연결됐지만 event_settings 조회에 실패했습니다.', detail: error.message },
        { status: 500 },
      )
    }

    if (!data) {
      return NextResponse.json(
        { ok: false, message: '연결은 됐지만 초기 SQL을 아직 실행하지 않았거나 기본 설정 행이 없습니다.' },
        { status: 404 },
      )
    }

    return NextResponse.json({ ok: true, message: 'Supabase 연결 성공', eventTitle: data.title })
  } catch (error) {
    return NextResponse.json(
      { ok: false, message: error instanceof Error ? error.message : '알 수 없는 연결 오류' },
      { status: 500 },
    )
  }
}
