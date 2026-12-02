import { setTimeout } from 'node:timers/promises'
import { after } from 'next/server'
import webPush, { type PushSubscription } from 'web-push'
import { authenticate } from '../../../../lib/auth'
import { readPlaylistBody } from '../../../../lib/playlist-body'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const delaySeconds = 25
const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { 'Cache-Control': 'private, no-store' },
})

function vapidKeys() {
  const publicKey = process.env.WEB_PUSH_PUBLIC_KEY
  const privateKey = process.env.WEB_PUSH_PRIVATE_KEY
  if (!publicKey || !privateKey || !/^[\w-]{87}$/.test(publicKey) || !/^[\w-]{43}$/.test(privateKey)) return null
  return { subject: 'https://fitsync-app-features.vercel.app', publicKey, privateKey }
}

function parseSubscription(value: unknown): PushSubscription | null {
  if (!value || typeof value !== 'object') return null
  const { endpoint, keys } = value as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
  // Android Chrome uses Google's push service. Only send to its subscription paths.
  if (typeof endpoint !== 'string' || !/^https:\/\/fcm\.googleapis\.com\/(?:fcm\/send|wp)\/[\w:.-]{1,2048}$/.test(endpoint)) return null
  if (typeof keys?.p256dh !== 'string' || !/^B[\w-]{86}$/.test(keys.p256dh)) return null
  if (typeof keys.auth !== 'string' || !/^[\w-]{22}$/.test(keys.auth)) return null
  return { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } }
}

export function GET() {
  const keys = vapidKeys()
  return keys ? json({ publicKey: keys.publicKey }) : json({ error: 'Android test alerts are unavailable.' }, 503)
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

  after(async () => {
    await setTimeout(delaySeconds * 1000)
    try {
      await webPush.sendNotification(subscription, JSON.stringify({ type: 'fitsync-android-test' }), {
        vapidDetails: keys,
        TTL: 120,
        urgency: 'high',
        timeout: 8000,
      })
    } catch (error) {
      const status = error && typeof error === 'object' && 'statusCode' in error ? error.statusCode : undefined
      console.error('FitSync Android test push did not send.', typeof status === 'number' ? status : 'delivery error')
    }
  })
  return json({ delaySeconds }, 202)
}
