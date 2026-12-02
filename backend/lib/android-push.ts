import webPush, { type PushSubscription } from 'web-push'

export function vapidKeys() {
  const publicKey = process.env.WEB_PUSH_PUBLIC_KEY
  const privateKey = process.env.WEB_PUSH_PRIVATE_KEY
  if (!publicKey || !privateKey || !/^[\w-]{87}$/.test(publicKey) || !/^[\w-]{43}$/.test(privateKey)) return null
  return { subject: 'https://fitsync-app-features.vercel.app', publicKey, privateKey }
}

export function parseSubscription(value: unknown): PushSubscription | null {
  if (!value || typeof value !== 'object') return null
  const { endpoint, keys } = value as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
  // Android Chrome uses Google's push service. Only send to its subscription paths.
  if (typeof endpoint !== 'string' || !/^https:\/\/fcm\.googleapis\.com\/(?:fcm\/send|wp)\/[\w:.-]{1,2048}$/.test(endpoint)) return null
  if (typeof keys?.p256dh !== 'string' || !/^B[\w-]{86}$/.test(keys.p256dh)) return null
  if (typeof keys.auth !== 'string' || !/^[\w-]{22}$/.test(keys.auth)) return null
  return { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } }
}

export function sendAndroidPush(subscription: PushSubscription, payload: Record<string, unknown>, keys: NonNullable<ReturnType<typeof vapidKeys>>, ttl: number) {
  return webPush.sendNotification(subscription, JSON.stringify(payload), {
    vapidDetails: keys, TTL: ttl, urgency: 'high', timeout: 8000,
  })
}
