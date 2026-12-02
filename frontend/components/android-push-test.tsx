'use client'

import { useEffect, useState } from 'react'
import { accountRequest } from '@/lib/account-request'
import { usePlanAccount } from '@/lib/playlist-account'

const endpoint = '/api/notifications/android-test'
const supported = () => /Android/i.test(navigator.userAgent) &&
  'PushManager' in window && 'serviceWorker' in navigator && typeof Notification !== 'undefined'

function decodeKey(key: string) {
  const base64 = key.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(key.length / 4) * 4, '=')
  return Uint8Array.from(atob(base64), character => character.charCodeAt(0))
}

async function activeWorker(registration: ServiceWorkerRegistration) {
  if (registration.active) return registration
  const worker = registration.installing ?? registration.waiting
  if (!worker) throw new Error('The notification worker is unavailable. Reopen FitSync and try again.')
  await new Promise<void>((resolve, reject) => {
    const signal = AbortSignal.timeout(8000)
    const check = () => {
      if (worker.state === 'activated' && registration.active) finish()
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

export function AndroidPushTest({ enabled }: { enabled: boolean }) {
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

  if (!available || !owner || !enabled) return null

  async function sendTest() {
    if (Notification.permission !== 'granted') {
      setFeedback('Allow notifications for FitSync in Chrome before sending a test.')
      return
    }
    setBusy(true)
    setFeedback('')
    try {
      const config = await accountRequest(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(10000) }, 'Android notifications')
      if (typeof config.publicKey !== 'string') throw new Error('Android test alerts are unavailable.')
      const key = decodeKey(config.publicKey)
      const registration = await activeWorker(await navigator.serviceWorker.register('/notifications-sw.js', { scope: '/notifications/' }))
      let subscription = await registration.pushManager.getSubscription()
      const currentKey = subscription?.options.applicationServerKey
      if (subscription && (currentKey?.byteLength !== key.byteLength ||
        !new Uint8Array(currentKey).every((byte, index) => byte === key[index]))) {
        await subscription.unsubscribe()
        subscription = null
      }
      subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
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
    <button className="st-primary" type="button" disabled={busy || Boolean(nextTestAt)} onClick={() => void sendTest()}>
      {busy ? 'Scheduling test…' : 'Send test notification'}
    </button>
    {feedback && <p role="status">{feedback}</p>}
  </>
}
