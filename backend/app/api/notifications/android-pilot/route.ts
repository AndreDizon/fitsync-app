import { createHash } from 'node:crypto'
import { authenticate } from '../../../../lib/auth'
import { pilotDatabase, pilotTimeZone, remainingPilotWeeks, syncPilotPlan } from '../../../../lib/android-push-pilot'
import { parseSubscription, vapidKeys } from '../../../../lib/android-push'
import { readPlaylistBody } from '../../../../lib/playlist-body'
import { androidPilotFeatures, androidPilotIsOpen } from '../../../../../shared/android-push-pilot'
import { parsePlanWeek } from '../../../../../shared/daily-plans'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
const unavailable = () => json({ error: 'Closed-app pilot alerts are temporarily unavailable.' }, 503)
const hashEndpoint = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex')

export async function GET(request: Request) {
  if (!androidPilotIsOpen()) return json({ active: false })
  const auth = await authenticate(request)
  if (auth.response) return auth.response
  const db = pilotDatabase()
  if (!db || !vapidKeys()) return unavailable()
  const { data, error } = await db.from('android_push_pilot_devices').select('features').eq('user_id', auth.user!.id).maybeSingle()
  if (error) return unavailable()
  return json({ active: true, features: data?.features ?? null })
}

export async function POST(request: Request) {
  if (!androidPilotIsOpen()) return json({ error: 'The December 2 closed-app pilot is over.' }, 410)
  const auth = await authenticate(request)
  if (auth.response) return auth.response
  const db = pilotDatabase()
  if (!db || !vapidKeys()) return unavailable()
  const body = await readPlaylistBody(request)
  if (body.response) return body.response
  const input = body.value as { subscription?: unknown; features?: unknown } | null
  const subscription = parseSubscription(input?.subscription)
  const requested = input?.features
  if (!subscription || !Array.isArray(requested) || requested.length > androidPilotFeatures.length ||
    requested.some(feature => !androidPilotFeatures.includes(feature))) {
    return json({ error: 'Enable device alerts in Chrome on Android and choose which alerts to receive.' }, 400)
  }
  const features = androidPilotFeatures.filter(feature => requested.includes(feature))
  const userId = auth.user!.id
  const zone = pilotTimeZone(auth.user!.user_metadata?.fitsync_onboarding?.timeZone)
  const { error } = await db.from('android_push_pilot_devices').upsert({
    user_id: userId, endpoint_hash: hashEndpoint(subscription.endpoint), subscription, features,
  }, { onConflict: 'user_id' })
  if (error?.code === '23505') return json({ error: 'This browser is already enrolled with another FitSync account. Stop its closed-app alerts first.' }, 409)
  if (error) return unavailable()

  if (features.some(feature => ['workoutStart', 'exercise', 'meal', 'water'].includes(feature))) {
    const saved = await auth.client!.from('daily_plan_weeks').select('document,revision')
      .eq('user_id', userId).in('week_start', remainingPilotWeeks(zone))
    try {
      if (saved.error) throw saved.error
      await Promise.all(saved.data.map(row => {
        const document = parsePlanWeek({ ...row.document, revision: row.revision })
        if (!document) throw new Error('The saved plan could not be read.')
        return syncPilotPlan(db, userId, document, zone)
      }))
    } catch {
      return json({ error: 'Device registered, but scheduled reminders could not sync. Update today’s alerts to retry.' }, 503)
    }
  }
  return json({ active: true, features })
}

export async function DELETE(request: Request) {
  if (!androidPilotIsOpen()) return json({ active: false })
  const auth = await authenticate(request)
  if (auth.response) return auth.response
  const db = pilotDatabase()
  if (!db) return unavailable()
  const { error } = await db.from('android_push_pilot_devices').delete().eq('user_id', auth.user!.id)
  return error ? unavailable() : json({ active: true, features: null })
}
