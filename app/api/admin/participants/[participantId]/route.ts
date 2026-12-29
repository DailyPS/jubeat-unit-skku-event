import { NextResponse, type NextRequest } from 'next/server'
import { ADMIN_COOKIE_NAME, verifyAdminSessionToken } from '@/lib/admin/session'
import { createAdminSupabaseClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const STORAGE_PAGE_SIZE = 1000
const STORAGE_BATCH_SIZE = 100
const MAX_STORAGE_PAGES = 100
const MAX_FOLDER_DEPTH = 8

type StorageListEntry = {
  name: string
  id?: string | null
}

function jsonError(message: string, status: number) {
  return NextResponse.json(
    { ok: false, message },
    { status, headers: { 'Cache-Control': 'no-store' } },
  )
}

async function listFilesRecursively(
  supabase: ReturnType<typeof createAdminSupabaseClient>,
  folderPath: string,
  depth = 0,
): Promise<string[]> {
  if (depth > MAX_FOLDER_DEPTH) {
    throw new Error('참가자 사진 폴더 구조가 예상보다 깊어 안전하게 삭제를 중단했습니다.')
  }

  const filePaths: string[] = []
  for (let page = 0; page < MAX_STORAGE_PAGES; page += 1) {
    const offset = page * STORAGE_PAGE_SIZE
    const { data, error } = await supabase.storage.from('mission-evidence').list(folderPath, {
      limit: STORAGE_PAGE_SIZE,
      offset,
      sortBy: { column: 'name', order: 'asc' },
    })
    if (error) throw error

    const entries = (data ?? []) as StorageListEntry[]
    for (const entry of entries) {
      if (!entry || typeof entry.name !== 'string' || !entry.name) continue
      const path = `${folderPath}/${entry.name}`
      // Storage list represents folders with a null id; file objects have an id.
      if (entry.id == null) {
        filePaths.push(...await listFilesRecursively(supabase, path, depth + 1))
      } else {
        filePaths.push(path)
      }
    }

    if (entries.length < STORAGE_PAGE_SIZE) return filePaths
    if (page === MAX_STORAGE_PAGES - 1) {
      throw new Error('참가자 사진 파일이 너무 많아 안전하게 삭제를 중단했습니다.')
    }
  }

  return filePaths
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ participantId: string }> },
) {
  if (!verifyAdminSessionToken(request.cookies.get(ADMIN_COOKIE_NAME)?.value)) {
    return jsonError('운영진 로그인이 필요합니다.', 401)
  }

  const { participantId } = await context.params
  if (!UUID_PATTERN.test(participantId)) {
    return jsonError('참가자 ID 형식이 올바르지 않습니다.', 400)
  }

  let body: { confirmationNickname?: unknown }
  try {
    body = await request.json()
  } catch {
    return jsonError('삭제 확인 정보가 올바르지 않습니다.', 400)
  }

  if (typeof body.confirmationNickname !== 'string' || !body.confirmationNickname.trim()) {
    return jsonError('삭제를 확인하려면 참가자 닉네임을 입력해 주세요.', 400)
  }

  try {
    const supabase = createAdminSupabaseClient()
    const { data: participant, error: participantError } = await supabase
      .from('participants')
      .select('id, auth_user_id, nickname')
      .eq('id', participantId)
      .maybeSingle()

    if (participantError) throw participantError
    if (!participant) return jsonError('참가자를 찾을 수 없습니다. 목록을 새로고침해 주세요.', 404)

    if (body.confirmationNickname !== participant.nickname) {
      return jsonError('입력한 닉네임이 일치하지 않습니다. 삭제를 취소했습니다.', 400)
    }

    // Verify the Auth record exists before touching any submitted evidence.
    const { data: authUser, error: authLookupError } = await supabase.auth.admin.getUserById(participant.auth_user_id)
    if (authLookupError || !authUser.user) {
      console.error('Participant Auth lookup failed:', authLookupError)
      return jsonError('연결된 익명 인증 계정을 확인하지 못했습니다. 참가자 데이터는 유지했습니다.', 500)
    }

    // Supabase Auth refuses to delete a user who still owns Storage objects.
    // Enumerate the complete per-user folder, including orphan uploads that may
    // not have a matching submissions row, and remove them before Auth deletion.
    const evidenceBucket = supabase.storage.from('mission-evidence')
    const ownedFilePaths = await listFilesRecursively(supabase, participant.auth_user_id)

    for (let index = 0; index < ownedFilePaths.length; index += STORAGE_BATCH_SIZE) {
      const batch = ownedFilePaths.slice(index, index + STORAGE_BATCH_SIZE)
      const { error } = await evidenceBucket.remove(batch)
      if (error) {
        console.error('Participant evidence cleanup failed:', {
          participantId,
          nickname: participant.nickname,
          error,
          batchSize: batch.length,
        })
        return jsonError(
          '제출 사진 정리에 실패해 삭제를 중단했습니다. 참가자 계정과 DB 기록은 유지되어 있습니다. 다시 시도하기 전에 Storage 접근 상태를 확인해 주세요.',
          500,
        )
      }
    }

    // Hard-delete the anonymous Auth account. The initial schema defines
    // participants.auth_user_id ON DELETE CASCADE, and submissions and
    // stage_completions also cascade from participants.
    const { error: authDeleteError } = await supabase.auth.admin.deleteUser(participant.auth_user_id)
    if (authDeleteError) {
      console.error('Participant Auth deletion failed after Storage cleanup:', authDeleteError)
      return jsonError(
        '사진 파일 정리는 완료했지만 익명 인증 계정 삭제에 실패했습니다. 참가자 DB 기록은 유지되어 있습니다. 다시 시도해 주세요.',
        500,
      )
    }

    return NextResponse.json({
      ok: true,
      nickname: participant.nickname,
      deletedPhotoCount: ownedFilePaths.length,
      storageCleanupComplete: true,
      message: '참가자 익명 계정, 닉네임, 제출·검수 기록, 스테이지 완료 기록 및 제출 사진을 삭제했습니다.',
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Admin participant deletion error:', error)
    const message = error instanceof Error ? error.message : '참가자 데이터를 삭제하지 못했습니다.'
    return jsonError(message, 500)
  }
}
