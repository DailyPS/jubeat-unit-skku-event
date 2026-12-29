import 'server-only'

import { createHmac, createHash, timingSafeEqual } from 'node:crypto'

export const ADMIN_COOKIE_NAME = 'jubeat_admin_session'
export const ADMIN_SESSION_MAX_AGE = 60 * 60 * 8

function getSessionSecret(): string {
  const secret = process.env.ADMIN_SESSION_SECRET
  if (!secret || secret.length < 32) {
    throw new Error('ADMIN_SESSION_SECRET이 설정되지 않았거나 32자 미만입니다.')
  }
  return secret
}

function constantTimeTextEqual(left: string, right: string): boolean {
  const leftHash = createHash('sha256').update(left).digest()
  const rightHash = createHash('sha256').update(right).digest()
  return timingSafeEqual(leftHash, rightHash)
}

export function verifyAdminPin(candidate: unknown): boolean {
  const expected = process.env.ADMIN_PIN
  if (!expected || typeof candidate !== 'string' || candidate.length === 0) return false
  return constantTimeTextEqual(candidate, expected)
}

function signExpiry(expiry: string): string {
  return createHmac('sha256', getSessionSecret()).update(`v1:${expiry}`).digest('base64url')
}

export function createAdminSessionToken(): string {
  const expiry = String(Math.floor(Date.now() / 1000) + ADMIN_SESSION_MAX_AGE)
  return `${expiry}.${signExpiry(expiry)}`
}

export function verifyAdminSessionToken(token: string | undefined | null): boolean {
  if (!token) return false
  const [expiry, signature, extra] = token.split('.')
  if (!expiry || !signature || extra !== undefined) return false
  const expiryNumber = Number(expiry)
  if (!Number.isSafeInteger(expiryNumber) || expiryNumber <= Math.floor(Date.now() / 1000)) return false

  try {
    const expected = Buffer.from(signExpiry(expiry))
    const received = Buffer.from(signature)
    return expected.length === received.length && timingSafeEqual(expected, received)
  } catch {
    return false
  }
}
