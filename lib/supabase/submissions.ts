'use client'

import { createClient } from './client'
import type { ParticipantProfile } from './participants'
import { getSupabaseErrorInfo } from './errors'

const BUCKET_NAME = 'mission-evidence'
const MAX_FILE_SIZE = 8 * 1024 * 1024
const ALLOWED_CONTENT_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const SUBMISSION_COLUMNS = 'id, participant_id, mission_id, image_path, status, review_note, submitted_at, reviewed_at'

export type ParticipantSubmission = {
  id: string
  participantId: string
  missionId: string
  imagePath: string | null
  status: 'pending' | 'approved' | 'rejected'
  reason: string
  submittedAt: string
  reviewedAt: string | null
}

function extensionForMimeType(mimeType: string): string {
  if (mimeType === 'image/png') return 'png'
  if (mimeType === 'image/webp') return 'webp'
  return 'jpg'
}

function submissionError(error: unknown): Error {
  const info = getSupabaseErrorInfo(error)
  let message = info.message

  if (info.code === '42501') {
    message = '사진 제출 권한이 거부되었습니다. submissions 테이블의 SELECT/INSERT 권한 및 RLS 정책과 Storage 업로드 정책을 확인해 주세요.'
  } else if (info.code === '23503') {
    message = '참가자 또는 미션 정보를 찾을 수 없습니다. 참가자 등록 상태와 Supabase 미션 데이터를 확인해 주세요.'
  } else if (info.code === '23505') {
    message = '이미 제출된 미션입니다. 현재 제출 상태를 새로고침해 주세요.'
  } else if (info.status === 413 || info.code === '413') {
    message = '사진 용량이 너무 큽니다. 8MB 이하의 사진을 선택해 주세요.'
  }

  const normalized = new Error(message)
  normalized.name = info.name || 'SupabaseSubmissionError'
  Object.assign(normalized, {
    code: info.code,
    status: info.status,
    details: info.details,
    hint: info.hint,
  })
  return normalized
}

function mapSubmission(row: Record<string, unknown>): ParticipantSubmission {
  const status = row.status === 'approved' || row.status === 'rejected' ? row.status : 'pending'
  return {
    id: String(row.id),
    participantId: String(row.participant_id),
    missionId: String(row.mission_id),
    imagePath: typeof row.image_path === 'string' ? row.image_path : null,
    status,
    reason: typeof row.review_note === 'string' ? row.review_note : '',
    submittedAt: String(row.submitted_at),
    reviewedAt: typeof row.reviewed_at === 'string' ? row.reviewed_at : null,
  }
}

/** Load the most recent submission attempt for each mission owned by this participant. */
export async function loadParticipantSubmissions(participantId: string): Promise<ParticipantSubmission[]> {
  try {
    const supabase = createClient()
    const { data, error } = await supabase
      .from('submissions')
      .select(SUBMISSION_COLUMNS)
      .eq('participant_id', participantId)
      .order('submitted_at', { ascending: false })

    if (error) throw error

    const latestByMission = new Map<string, ParticipantSubmission>()
    for (const row of data ?? []) {
      const submission = mapSubmission(row as Record<string, unknown>)
      if (!latestByMission.has(submission.missionId)) {
        latestByMission.set(submission.missionId, submission)
      }
    }
    return [...latestByMission.values()]
  } catch (error) {
    throw submissionError(error)
  }
}

/** Upload a compressed image to the participant's private Storage folder and create a pending submission. */
export async function uploadMissionEvidence(input: {
  participant: ParticipantProfile
  missionId: string
  file: Blob
}): Promise<ParticipantSubmission> {
  try {
    const { participant, missionId, file } = input
    if (!participant?.id || !participant.auth_user_id) {
      throw new Error('참가자 정보를 확인할 수 없습니다. 닉네임을 다시 등록해 주세요.')
    }
    if (!missionId) throw new Error('미션 정보를 확인할 수 없습니다. 페이지를 새로고침해 주세요.')
    if (!(file instanceof Blob) || !ALLOWED_CONTENT_TYPES.has(file.type)) {
      throw new Error('JPG, PNG, WebP 형식의 사진만 제출할 수 있습니다.')
    }
    if (file.size <= 0 || file.size > MAX_FILE_SIZE) {
      throw new Error('압축된 사진이 8MB를 초과합니다. 더 작은 사진을 선택해 주세요.')
    }

    const supabase = createClient()
    const { data: authData, error: authError } = await supabase.auth.getUser()
    if (authError) throw authError
    if (!authData.user || authData.user.id !== participant.auth_user_id) {
      throw new Error('참가자 인증 세션이 일치하지 않습니다. 페이지를 새로고침한 뒤 다시 시도해 주세요.')
    }

    // Do not allow another submission while the latest attempt is pending or approved.
    const { data: latest, error: latestError } = await supabase
      .from('submissions')
      .select('id, status')
      .eq('participant_id', participant.id)
      .eq('mission_id', missionId)
      .order('submitted_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (latestError) throw latestError
    if (latest?.status === 'pending') {
      throw new Error('이미 검수 대기 중인 사진이 있습니다. 운영진의 확인을 기다려 주세요.')
    }
    if (latest?.status === 'approved') {
      throw new Error('이미 승인된 미션입니다.')
    }

    const extension = extensionForMimeType(file.type)
    const objectPath = `${authData.user.id}/${missionId}/${crypto.randomUUID()}.${extension}`
    const { error: uploadError } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(objectPath, file, {
        cacheControl: '3600',
        contentType: file.type,
        upsert: false,
      })

    if (uploadError) throw uploadError

    const { data, error: insertError } = await supabase
      .from('submissions')
      .insert({
        participant_id: participant.id,
        mission_id: missionId,
        image_path: objectPath,
        status: 'pending',
      })
      .select(SUBMISSION_COLUMNS)
      .single()

    if (insertError) throw insertError
    return mapSubmission(data as Record<string, unknown>)
  } catch (error) {
    throw submissionError(error)
  }
}
