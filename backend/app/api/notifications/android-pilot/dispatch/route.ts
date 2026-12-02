import { timingSafeEqual } from 'node:crypto'
import { parseSubscription, sendAndroidPush, vapidKeys } from '../../../../../lib/android-push'
import { pilotDatabase } from '../../../../../lib/android-push-pilot'
import { androidPilotEndsAt, androidPilotIsOpen, type AndroidPilotFeature } from '../../../../../../shared/android-push-pilot'
import { isNotificationTarget } from '../../../../../../shared/notifications'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

const copy: Record<AndroidPilotFeature, [string, string]> = {
  workoutStart: ['Your workout is coming up', 'Open FitSync to see what’s planned.'],
  exercise: ['Time for your next exercise', 'Open your workout plan when you’re ready.'],
  meal: ['Your meal is scheduled', 'Open FitSync to check your meal plan.'],
  water: ['A moment for water', 'Take a water break and update your water log.'],
  gym: ['New gym update', 'Open FitSync to see what changed.'],
  like: ['Someone liked your post', 'Open FitSync to see the activity.'],
  comment: ['Someone commented on your post', 'Open FitSync to join the conversation.'],
}

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const expected = Buffer.from('Bearer ' + secret)
  const actual = Buffer.from(request.headers.get('authorization') ?? '')
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

export async function POST(request: Request) {
  if (!authorized(request)) return Response.json({ error: 'Unauthorized' }, { status: 401 })
  if (!androidPilotIsOpen()) return Response.json({ active: false })
  const keys = vapidKeys()
  const db = pilotDatabase()
  if (!keys || !db) return Response.json({ error: 'Push service unavailable.' }, { status: 503 })
  const claimed = await db.rpc('claim_android_push_pilot')
  if (claimed.error) return Response.json({ error: 'Reminder queue unavailable.' }, { status: 503 })

  const deliveries = await Promise.allSettled((claimed.data ?? []).map(async (row: {
    user_id: string; endpoint_hash: string; event_key: string; feature: AndroidPilotFeature; target: unknown; subscription: unknown
  }) => {
    const subscription = parseSubscription(row.subscription)
    const ttl = Math.min(300, Math.floor((androidPilotEndsAt - Date.now()) / 1000))
    if (!subscription || !isNotificationTarget(row.target) || !Object.hasOwn(copy, row.feature) || ttl < 1) return false
    const [title, body] = copy[row.feature]
    try {
      await sendAndroidPush(subscription, {
        type: 'fitsync-android-pilot', title, body, target: row.target, expiresAt: androidPilotEndsAt,
        tag: 'fitsync:' + row.event_key,
      }, keys, ttl)
      return true
    } catch (error) {
      const status = error && typeof error === 'object' && 'statusCode' in error ? error.statusCode : null
      if (status === 404 || status === 410) {
        await db.from('android_push_pilot_devices').delete().eq('user_id', row.user_id).eq('endpoint_hash', row.endpoint_hash)
      }
      return false
    }
  }))
  const accepted = deliveries.filter(result => result.status === 'fulfilled' && result.value).length
  if (accepted !== deliveries.length) console.error('FitSync pilot push sends skipped or declined:', deliveries.length - accepted)
  return Response.json({ active: true, claimed: deliveries.length, accepted })
}
