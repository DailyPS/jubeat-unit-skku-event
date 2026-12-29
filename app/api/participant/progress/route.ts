import { NextResponse } from 'next/server'
import { getAuthenticatedParticipant } from '@/lib/participant/authenticated'
import { createAdminSupabaseClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const identity = await getAuthenticatedParticipant()
    if (!identity) {
      return NextResponse.json({ ok: false, message: '참가자 인증이 필요합니다.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
    }

    const admin = createAdminSupabaseClient()
    const { data, error } = await admin
      .from('stage_completions')
      .select('stage_id, completed_at')
      .eq('participant_id', identity.participant.id)
      .order('stage_id', { ascending: true })

    if (error) throw error

    return NextResponse.json({
      ok: true,
      participantId: identity.participant.id,
      completedStages: (data ?? []).map((row) => Number(row.stage_id)),
      completions: data ?? [],
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Participant progress load error:', error)
    const message = error instanceof Error ? error.message : '참가자 진행 상황을 불러오지 못했습니다.'
    return NextResponse.json({ ok: false, message }, { status: 500, headers: { 'Cache-Control': 'no-store' } })
  }
}
