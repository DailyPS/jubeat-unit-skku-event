'use client'

import { createClient } from './client'

export type PublicMission = {
  id: string
  title: string
  description: string
  verification: 'photo' | 'self'
  position: number
}

export type PublicStage = {
  id: number
  title: string
  description: string
  quizPrompt: string
  /** Quiz answers are deliberately never fetched into the browser. */
  quizAnswer: string
  missions: PublicMission[]
}

type StageContentRow = {
  id: number | string
  title: string
  description: string | null
  quiz_prompt: string | null
}

export type PublicEventContent = {
  settings: {
    title: string
    subtitle: string
    reward: string
    eventNote: string
  }
  stages: PublicStage[]
}

/**
 * Load only public event content. Do not query stage_quiz_keys here: quiz
 * answers must stay server-side and will be checked by a server endpoint later.
 */
export async function loadPublicEventContent(): Promise<PublicEventContent> {
  const supabase = createClient()

  const [settingsResult, stagesResult, missionsResult] = await Promise.all([
    supabase
      .from('event_settings')
      .select('title, subtitle, reward, event_note')
      .eq('id', 1)
      .maybeSingle(),
    supabase
      .from('stages')
      .select('id, title, description, quiz_prompt, sort_order')
      .order('sort_order', { ascending: true }),
    supabase
      .from('missions')
      .select('id, stage_id, title, description, verification_type, panel_position, sort_order')
      .eq('is_active', true)
      .order('sort_order', { ascending: true }),
  ])

  if (settingsResult.error) throw settingsResult.error
  if (stagesResult.error) throw stagesResult.error
  if (missionsResult.error) throw missionsResult.error

  if (!settingsResult.data) {
    throw new Error('event_settings 기본 설정을 찾을 수 없습니다. 초기 데이터베이스 SQL을 확인해 주세요.')
  }
  if (!stagesResult.data?.length) {
    throw new Error('등록된 스테이지가 없습니다. Supabase의 stages 테이블을 확인해 주세요.')
  }

  const missionsByStage = new Map<number, PublicMission[]>()
  for (const row of missionsResult.data ?? []) {
    const stageId = Number(row.stage_id)
    const missions = missionsByStage.get(stageId) ?? []
    missions.push({
      id: String(row.id),
      title: String(row.title),
      description: String(row.description ?? ''),
      verification: row.verification_type === 'self' ? 'self' : 'photo',
      position: Number(row.panel_position),
    })
    missionsByStage.set(stageId, missions)
  }

  return {
    settings: {
      title: settingsResult.data.title,
      subtitle: settingsResult.data.subtitle,
      reward: settingsResult.data.reward,
      eventNote: settingsResult.data.event_note,
    },
    stages: stagesResult.data.map((row: StageContentRow) => ({
      id: Number(row.id),
      title: row.title,
      description: row.description ?? '',
      quizPrompt: row.quiz_prompt ?? '',
      quizAnswer: '',
      missions: missionsByStage.get(Number(row.id)) ?? [],
    })),
  }
}
