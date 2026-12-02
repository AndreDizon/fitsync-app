import { setTimeout } from 'node:timers/promises'
import { after } from 'next/server'
import { authenticate } from '../../../../lib/auth'
import { readPlaylistBody } from '../../../../lib/playlist-body'
import { parseSubscription, sendAndroidPush, vapidKeys } from '../../../../lib/android-push'
import { petCatalog, petIds, type PetId } from '../../../../../shared/streak-pets'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const delaySeconds = 25
const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { 'Cache-Control': 'private, no-store' },
})

export function GET() {
  const keys = vapidKeys()
  return keys ? json({ publicKey: keys.publicKey, personalizedTest: true }) : json({ error: 'Android test alerts are unavailable.' }, 503)
}

export async function POST(request: Request) {
  const auth = await authenticate(request)
  if (auth.response) return auth.response
  const keys = vapidKeys()
  if (!keys) return json({ error: 'Android test alerts are unavailable.' }, 503)

  const body = await readPlaylistBody(request)
  if (body.response) return body.response
  const subscription = parseSubscription(body.value)
  if (!subscription) return json({ error: 'Open FitSync in Chrome on Android and enable notifications for this device.' }, 400)

  const reservation = await auth.client!.rpc('reserve_android_push_test')
  if (reservation.error) return json({ error: 'Android test alerts are temporarily unavailable.' }, 503)
  if (reservation.data !== true) return json({ error: 'Wait one minute before sending another test notification.' }, 429)

  const metadata = auth.user!.user_metadata
  const name = [metadata.username, metadata.display_name, metadata.full_name]
    .find(value => typeof value === 'string' && value.trim())?.trim().replace(/\s+/g, ' ').slice(0, 40)
  const greeting = name ? `Hey, ${name}! How’s your day going?` : 'Hey! How’s your day going?'
  const lobby = await auth.client!.from('streak_pet_lobbies').select('active')
    .eq('user_id', auth.user!.id).maybeSingle()
  const active = lobby.data?.active as PetId | null | undefined
  const message = lobby.error
    ? 'Ready to get moving?'
    : active && petIds.includes(active)
      ? `${petCatalog[active].name} misses you. Ready to get moving together?`
      : 'Your first streak egg is waiting. Ready to hatch a little workout buddy?'
  const payload = { type: 'fitsync-android-test', body: `${greeting} ${message}` }

  after(async () => {
    await setTimeout(delaySeconds * 1000)
    try {
      await sendAndroidPush(subscription, payload, keys, 120)
    } catch (error) {
      const status = error && typeof error === 'object' && 'statusCode' in error ? error.statusCode : undefined
      console.error('FitSync Android test push did not send.', typeof status === 'number' ? status : 'delivery error')
    }
  })
  return json({ delaySeconds }, 202)
}
