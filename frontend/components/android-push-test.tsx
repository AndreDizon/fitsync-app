'use client'

import { useEffect, useState } from 'react'
import { accountRequest } from '@/lib/account-request'
import { usePlanAccount } from '@/lib/playlist-account'
import { androidPilotEndsAt, androidPilotFeatures, androidPilotIsOpen, type AndroidPilotFeature } from '../../shared/android-push-pilot'
import type { NotificationPreferences } from '../../shared/notifications'

const endpoint = '/api/notifications/android-test'
const pilotEndpoint = '/api/notifications/android-pilot'
const supported = () => /Android/i.test(navigator.userAgent) &&
  'PushManager' in window && 'serviceWorker' in navigator && typeof Notification !== 'undefined'

function decodeKey(key: string) {
  const base64 = key.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(key.length / 4) * 4, '=')
  return Uint8Array.from(atob(base64), character => character.charCodeAt(0))
}

async function activeWorker(registration: ServiceWorkerRegistration) {
  // An installed PWA can still have the old worker even when the page is current.
  await registration.update()
  const worker = registration.installing ?? registration.waiting ?? registration.active
  if (!worker) throw new Error('The notification worker is unavailable. Reopen FitSync and try again.')
  await new Promise<void>((resolve, reject) => {
    const signal = AbortSignal.timeout(8000)
    const check = () => {
      if (worker.state === 'activated' && registration.active === worker) finish()
      else if (worker.state === 'redundant' || signal.aborted) finish(new Error('Notifications could not start. Reopen FitSync and try again.'))
    }
    const finish = (error?: Error) => {
      worker.removeEventListener('statechange', check)
      signal.removeEventListener('abort', check)
      if (error) reject(error)
      else resolve()
    }
    worker.addEventListener('statechange', check)
    signal.addEventListener('abort', check, { once: true })
    check()
  })
  return registration
}

async function verifyPersonalizedWorker(worker: ServiceWorker) {
  const channel = new MessageChannel()
  try {
    await new Promise<void>((resolve, reject) => {
      const signal = AbortSignal.timeout(2000)
      const timeout = () => reject(new Error('FitSync is still updating its notification worker. Reopen FitSync and try again.'))
      signal.addEventListener('abort', timeout, { once: true })
      channel.port1.onmessage = event => {
        signal.removeEventListener('abort', timeout)
        if (event.data === 'fitsync-personalized-test-ready') resolve()
        else timeout()
      }
      worker.postMessage('fitsync-personalized-test-check', [channel.port2])
    })
  } finally {
    channel.port1.close()
  }
}

async function androidSubscription(personalizedTest = false) {
  if (Notification.permission !== 'granted') throw new Error('Allow notifications for FitSync in Chrome first.')
  const config = await accountRequest(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(10000) }, 'Android notifications')
  if (typeof config.publicKey !== 'string') throw new Error('Android alerts are unavailable.')
  if (personalizedTest && config.personalizedTest !== true) throw new Error('The personalized test alert is still deploying. Try again shortly.')
  const key = decodeKey(config.publicKey)
  const registration = await activeWorker(await navigator.serviceWorker.register('/notifications-sw.js', {
    scope: '/notifications/',
    updateViaCache: 'none',
  }))
  if (personalizedTest) await verifyPersonalizedWorker(registration.active!)
  let subscription = await registration.pushManager.getSubscription()
  const currentKey = subscription?.options.applicationServerKey
  if (subscription && (currentKey?.byteLength !== key.byteLength ||
    !new Uint8Array(currentKey).every((byte, index) => byte === key[index]))) {
    await subscription.unsubscribe()
    subscription = null
  }
  return subscription ?? registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
}

export function AndroidPushTest({ preferences }: { preferences: NotificationPreferences }) {
  const owner = usePlanAccount()
  const [available, setAvailable] = useState(false)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [nextTestAt, setNextTestAt] = useState(0)

  useEffect(() => setAvailable(supported()), [])
  useEffect(() => {
    if (!nextTestAt) return
    const timer = window.setTimeout(() => setNextTestAt(0), Math.max(0, nextTestAt - Date.now()))
    return () => window.clearTimeout(timer)
  }, [nextTestAt])

  if (!available || !owner) return null

  async function sendTest() {
    setBusy(true)
    setFeedback('')
    try {
      const subscription = await androidSubscription(true)
      const result = await accountRequest(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(subscription.toJSON()),
        signal: AbortSignal.timeout(15000),
      }, 'Android test notification')
      setNextTestAt(Date.now() + 60000)
      setFeedback(`Test scheduled in about ${result.delaySeconds} seconds. Close FitSync and lock your phone now.`)
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Could not schedule the Android test notification.')
    } finally {
      setBusy(false)
    }
  }

  return <>
    {preferences.device && <button className="st-primary" type="button" disabled={busy || Boolean(nextTestAt)} onClick={() => void sendTest()}>
      {busy ? 'Scheduling test…' : 'Send test notification'}
    </button>}
    {feedback && <p role="status">{feedback}</p>}
    <AndroidPilotOptIn key={owner} preferences={preferences}/>
  </>
}

function AndroidPilotOptIn({ preferences }: { preferences: NotificationPreferences }) {
  const [open, setOpen] = useState(false)
  const [subscribedFeatures, setSubscribedFeatures] = useState<AndroidPilotFeature[] | null>(null)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  const selected = androidPilotFeatures.filter(feature => preferences[feature])

  useEffect(() => {
    if (!androidPilotIsOpen()) return
    setOpen(true)
    const timer = window.setTimeout(() => setOpen(false), androidPilotEndsAt - Date.now())
    const abort = new AbortController()
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(10000)])
    void accountRequest(pilotEndpoint, { signal, cache: 'no-store' }, 'Today’s alerts').then(result => {
      if (abort.signal.aborted) return
      setOpen(result.active === true)
      setSubscribedFeatures(result.features ?? null)
      setReady(true)
    }).catch(error => {
      if (!abort.signal.aborted) {
        setFeedback(error.message)
        setReady(true)
      }
    })
    return () => { window.clearTimeout(timer); abort.abort() }
  }, [])

  if (!open || (!preferences.device && !subscribedFeatures)) return null

  async function changeEnrollment(stop: boolean) {
    setBusy(true)
    setFeedback('')
    try {
      const result = stop
        ? await accountRequest(pilotEndpoint, { method: 'DELETE', signal: AbortSignal.timeout(10000) }, 'Today’s alerts')
        : await accountRequest(pilotEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription: (await androidSubscription()).toJSON(), features: selected }),
          signal: AbortSignal.timeout(15000),
        }, 'Today’s alerts')
      setSubscribedFeatures(result.features ?? null)
      setOpen(result.active === true)
      setFeedback(stop ? 'Closed-app alerts stopped.' : 'Closed-app alerts saved for today.')
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Could not update closed-app alerts.')
    } finally {
      setBusy(false)
    }
  }

  const changed = subscribedFeatures?.join() !== selected.join()
  return <div>
    <p>Closed-app alerts are available for December 2 only, Philippine time. They cover saved workout, meal and water reminders, plus new gym updates, likes and comments.</p>
    {preferences.device && <button className="st-primary" type="button" disabled={!ready || busy || (!subscribedFeatures && selected.length === 0)} onClick={() => void changeEnrollment(false)}>
      {subscribedFeatures ? 'Update today’s alerts' : 'Enable closed-app alerts today'}
    </button>}
    {subscribedFeatures && <button className="st-primary" type="button" disabled={busy} onClick={() => void changeEnrollment(true)}>Stop closed-app alerts</button>}
    {subscribedFeatures && changed && preferences.device && <p>Update today’s alerts to apply your changes.</p>}
    <p role="status">{feedback || (subscribedFeatures ? 'Closed-app alerts are enrolled.' : '')}</p>
  </div>
}
