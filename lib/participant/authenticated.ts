import 'server-only'

import { createClient } from '@/lib/supabase/server'

export async function getAuthenticatedParticipant() {
  const supabase = await createClient()
  const { data: authData, error: authError } = await supabase.auth.getUser()
  if (authError) throw authError
  if (!authData.user) return null

  const { data: participant, error: participantError } = await supabase
    .from('participants')
    .select('id, auth_user_id, nickname')
    .eq('auth_user_id', authData.user.id)
    .maybeSingle()

  if (participantError) throw participantError
  if (!participant) return null

  return { supabase, user: authData.user, participant }
}
