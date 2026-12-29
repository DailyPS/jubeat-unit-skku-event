import { NextResponse, type NextRequest } from 'next/server'
import { ADMIN_COOKIE_NAME, verifyAdminSessionToken } from '@/lib/admin/session'
import { createAdminSupabaseClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function unauthorized() {
  return NextResponse.json(
    { ok: false, message: '운영진 로그인이 필요합니다.' },
    { status: 401, headers: { 'Cache-Control': 'no-store' } },
  )
}

function badRequest(message: string) {
  return NextResponse.json({ ok: false, message }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
}

function serverError(error: unknown, fallback: string) {
  console.error('Admin content API error:', error)
  const message = error instanceof Error ? error.message : fallback
  return NextResponse.json({ ok: false, message }, { status: 500, headers: { 'Cache-Control': 'no-store' } })
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

export async function GET(request: NextRequest) {
  if (!verifyAdminSessionToken(request.cookies.get(ADMIN_COOKIE_NAME)?.value)) return unauthorized()

  try {
    const admin = createAdminSupabaseClient()
    const [settingsResult, stagesResult, missionsResult] = await Promise.all([
      admin.from('event_settings').select('id, title, subtitle, reward, event_note, updated_at').eq('id', 1).maybeSingle(),
      admin.from('stages').select('id, title, description, quiz_prompt, sort_order').order('sort_order', { ascending: true }),
      admin.from('missions').select('id, stage_id, title, description, verification_type, panel_position, sort_order, is_active, created_at, updated_at').order('stage_id', { ascending: true }).order('sort_order', { ascending: true }),
    ])

    if (settingsResult.error) throw settingsResult.error
    if (stagesResult.error) throw stagesResult.error
    if (missionsResult.error) throw missionsResult.error

    const missionsByStage = new Map<number, Array<Record<string, unknown>>>()
    for (const row of missionsResult.data ?? []) {
      const stageId = Number(row.stage_id)
      const list = missionsByStage.get(stageId) ?? []
      list.push({
        id: row.id,
        title: row.title,
        description: row.description ?? '',
        verification: row.verification_type === 'self' ? 'self' : 'photo',
        position: Number(row.panel_position),
        sortOrder: Number(row.sort_order ?? 0),
        isActive: Boolean(row.is_active),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      })
      missionsByStage.set(stageId, list)
    }

    return NextResponse.json({
      ok: true,
      settings: settingsResult.data ? {
        title: settingsResult.data.title,
        subtitle: settingsResult.data.subtitle,
        reward: settingsResult.data.reward,
        eventNote: settingsResult.data.event_note,
        updatedAt: settingsResult.data.updated_at,
      } : null,
      stages: (stagesResult.data ?? []).map((row: { id: number | string; title: string; description: string | null; quiz_prompt: string | null; sort_order: number }) => ({
        id: Number(row.id),
        title: row.title,
        description: row.description ?? '',
        quizPrompt: row.quiz_prompt ?? '',
        sortOrder: Number(row.sort_order),
        missions: missionsByStage.get(Number(row.id)) ?? [],
      })),
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return serverError(error, '이벤트 콘텐츠를 불러오지 못했습니다.')
  }
}

export async function POST(request: NextRequest) {
  if (!verifyAdminSessionToken(request.cookies.get(ADMIN_COOKIE_NAME)?.value)) return unauthorized()

  let body: Record<string, unknown>
  try {
    const parsed = await request.json()
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return badRequest('요청 형식이 올바르지 않습니다.')
    body = parsed as Record<string, unknown>
  } catch {
    return badRequest('요청 형식이 올바르지 않습니다.')
  }

  const action = body.action
  const now = new Date().toISOString()

  try {
    const admin = createAdminSupabaseClient()
    if (action === 'save-event-settings') {
      const title = typeof body.title === 'string' ? body.title.trim() : ''
      const subtitle = typeof body.subtitle === 'string' ? body.subtitle.trim() : ''
      const reward = typeof body.reward === 'string' ? body.reward.trim() : ''
      const eventNote = typeof body.eventNote === 'string' ? body.eventNote.trim() : ''
      if (!title || title.length > 100) return badRequest('이벤트 제목을 1~100자 이내로 입력해 주세요.')
      if (subtitle.length > 300 || reward.length > 160 || eventNote.length > 500) {
        return badRequest('소개 문구는 300자, 보상 문구는 160자, 안내 문구는 500자 이내로 입력해 주세요.')
      }

      const { error } = await admin.from('event_settings').upsert({
        id: 1, title, subtitle, reward, event_note: eventNote, updated_at: now,
      }, { onConflict: 'id' })
      if (error) throw error
      return NextResponse.json({ ok: true, message: '이벤트 기본 정보를 저장했습니다.' }, { headers: { 'Cache-Control': 'no-store' } })
    }

    if (action === 'save-stage') {
      const stageId = Number(body.stageId)
      const title = typeof body.title === 'string' ? body.title.trim() : ''
      const description = typeof body.description === 'string' ? body.description.trim() : ''
      if (!Number.isInteger(stageId) || stageId < 1 || stageId > 4) return badRequest('스테이지 번호가 올바르지 않습니다.')
      if (!title || title.length > 80) return badRequest('스테이지 이름을 1~80자 이내로 입력해 주세요.')
      if (description.length > 500) return badRequest('스테이지 설명은 500자 이내로 입력해 주세요.')

      const { data, error } = await admin.from('stages')
        .update({ title, description, updated_at: now })
        .eq('id', stageId)
        .select('id, title, description')
        .maybeSingle()
      if (error) throw error
      if (!data) return NextResponse.json({ ok: false, message: '해당 스테이지를 찾을 수 없습니다.' }, { status: 404 })
      return NextResponse.json({ ok: true, stage: data }, { headers: { 'Cache-Control': 'no-store' } })
    }

    if (action === 'add-mission') {
      const stageId = Number(body.stageId)
      if (!Number.isInteger(stageId) || stageId < 1 || stageId > 4) return badRequest('스테이지 번호가 올바르지 않습니다.')

      const [{ data: stage, error: stageError }, { data: existing, error: existingError }] = await Promise.all([
        admin.from('stages').select('id').eq('id', stageId).maybeSingle(),
        admin.from('missions').select('panel_position, sort_order').eq('stage_id', stageId).eq('is_active', true),
      ])
      if (stageError) throw stageError
      if (existingError) throw existingError
      if (!stage) return NextResponse.json({ ok: false, message: '해당 스테이지를 찾을 수 없습니다.' }, { status: 404 })

      const occupied = new Set((existing ?? []).map((row: { panel_position: number }) => Number(row.panel_position)))
      const position = Array.from({ length: 16 }, (_, index) => index).find((index) => !occupied.has(index))
      if (position === undefined) return NextResponse.json({ ok: false, message: '4×4 패널에 더 이상 배치할 수 없습니다. 미션을 최대 16개까지 활성화할 수 있습니다.' }, { status: 409 })

      const sortOrder = Math.max(0, ...(existing ?? []).map((row: { sort_order: number | null }) => Number(row.sort_order ?? 0))) + 1
      const { data, error } = await admin.from('missions').insert({
        stage_id: stageId,
        title: '새 미션',
        description: '도전 조건을 입력해 주세요.',
        verification_type: 'photo',
        panel_position: position,
        sort_order: sortOrder,
        is_active: true,
        updated_at: now,
      }).select('id, stage_id, title, description, verification_type, panel_position, sort_order, is_active').single()
      if (error) throw error
      return NextResponse.json({ ok: true, mission: data }, { status: 201, headers: { 'Cache-Control': 'no-store' } })
    }

    if (action === 'save-stage-missions') {
      const stageId = Number(body.stageId)
      if (!Number.isInteger(stageId) || stageId < 1 || stageId > 4) return badRequest('스테이지 번호가 올바르지 않습니다.')
      if (!Array.isArray(body.missions) || body.missions.length > 16) return badRequest('미션 목록은 배열이어야 하며 최대 16개까지 저장할 수 있습니다.')

      const missions: Array<{
        id: string
        title: string
        description: string
        verification_type: 'photo' | 'self'
        position: number
      }> = []

      for (const item of body.missions) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return badRequest('미션 데이터 형식이 올바르지 않습니다.')
        const row = item as Record<string, unknown>
        const id = row.id
        const title = typeof row.title === 'string' ? row.title.trim() : ''
        const description = typeof row.description === 'string' ? row.description.trim() : ''
        const verification = row.verification === 'self' ? 'self' : row.verification === 'photo' ? 'photo' : null
        const position = Number(row.position)

        if (!isUuid(id)) return badRequest('미션 ID가 올바르지 않습니다.')
        if (!title || title.length > 100) return badRequest('모든 미션 이름을 1~100자 이내로 입력해 주세요.')
        if (description.length > 1000) return badRequest('미션 설명은 1,000자 이내로 입력해 주세요.')
        if (!verification) return badRequest('미션 인증 방식이 올바르지 않습니다.')
        if (!Number.isInteger(position) || position < 0 || position > 15) return badRequest('패널 위치는 1~16번 중 하나여야 합니다.')

        missions.push({ id, title, description, verification_type: verification, position })
      }

      const ids = missions.map((item) => item.id)
      const positions = missions.map((item) => item.position)
      if (new Set(ids).size !== ids.length) return badRequest('같은 미션이 중복으로 포함되어 있습니다.')
      if (new Set(positions).size !== positions.length) return badRequest('각 미션의 패널 위치는 서로 달라야 합니다.')

      const { data, error } = await admin.rpc('admin_save_stage_missions', {
        p_stage_id: stageId,
        p_missions: missions,
      })
      if (error) {
        if (error.code === '23505') return NextResponse.json({ ok: false, message: '패널 위치가 중복되었습니다. 배치를 확인해 주세요.' }, { status: 409 })
        if (error.code === 'P0001' || error.code === '22023') return NextResponse.json({ ok: false, message: error.message || '미션 변경사항을 저장할 수 없습니다.' }, { status: 400 })
        throw error
      }
      return NextResponse.json({ ok: true, result: data, message: '스테이지 미션 변경사항을 저장했습니다.' }, { headers: { 'Cache-Control': 'no-store' } })
    }

    if (action === 'save-mission') {
      const stageId = Number(body.stageId)
      const missionId = body.missionId
      const title = typeof body.title === 'string' ? body.title.trim() : ''
      const description = typeof body.description === 'string' ? body.description.trim() : ''
      const verification = body.verification === 'self' ? 'self' : body.verification === 'photo' ? 'photo' : ''
      const position = Number(body.position)
      if (!Number.isInteger(stageId) || stageId < 1 || stageId > 4) return badRequest('스테이지 번호가 올바르지 않습니다.')
      if (!isUuid(missionId)) return badRequest('미션 ID가 올바르지 않습니다.')
      if (!title || title.length > 100) return badRequest('미션 이름을 1~100자 이내로 입력해 주세요.')
      if (description.length > 1000) return badRequest('미션 설명은 1,000자 이내로 입력해 주세요.')
      if (!verification) return badRequest('인증 방식이 올바르지 않습니다.')
      if (!Number.isInteger(position) || position < 0 || position > 15) return badRequest('패널 위치는 1~16번 중 하나여야 합니다.')

      const { data, error } = await admin.from('missions').update({
        title,
        description,
        verification_type: verification,
        panel_position: position,
        updated_at: now,
      }).eq('id', missionId).eq('stage_id', stageId)
        .select('id, stage_id, title, description, verification_type, panel_position, sort_order, is_active')
        .maybeSingle()
      if (error) {
        if (error.code === '23505') return NextResponse.json({ ok: false, message: '선택한 패널 위치는 이미 다른 활성 미션이 사용하고 있습니다.' }, { status: 409 })
        throw error
      }
      if (!data) return NextResponse.json({ ok: false, message: '미션을 찾을 수 없습니다.' }, { status: 404 })
      return NextResponse.json({ ok: true, mission: data }, { headers: { 'Cache-Control': 'no-store' } })
    }

    if (action === 'archive-mission' || action === 'restore-mission') {
      const stageId = Number(body.stageId)
      const missionId = body.missionId
      if (!Number.isInteger(stageId) || stageId < 1 || stageId > 4 || !isUuid(missionId)) return badRequest('스테이지 또는 미션 ID가 올바르지 않습니다.')

      const isActive = action === 'restore-mission'
      const { data, error } = await admin.from('missions').update({ is_active: isActive, updated_at: now })
        .eq('id', missionId).eq('stage_id', stageId)
        .select('id, is_active, panel_position')
        .maybeSingle()
      if (error) {
        if (error.code === '23505') return NextResponse.json({ ok: false, message: '해당 패널 위치를 다른 활성 미션이 사용하고 있습니다. 먼저 위치를 변경해 주세요.' }, { status: 409 })
        throw error
      }
      if (!data) return NextResponse.json({ ok: false, message: '미션을 찾을 수 없습니다.' }, { status: 404 })
      return NextResponse.json({ ok: true, mission: data }, { headers: { 'Cache-Control': 'no-store' } })
    }

    return badRequest('지원하지 않는 작업입니다.')
  } catch (error) {
    return serverError(error, '콘텐츠 정보를 저장하지 못했습니다.')
  }
}
