'use client'

import { useEffect, useState } from 'react'

const preferenceKey = 'fitsync:sync-fox:enabled'
const preferenceEvent = 'fitsync:sync-fox:preference'
let preference = true
export const syncFoxCelebrateEvent = 'fitsync:sync-fox:celebrate'
export const openCoachChatEvent = 'fitsync:open-coach-chat'

export function celebrateSyncFox() {
  window.dispatchEvent(new Event(syncFoxCelebrateEvent))
}

export function useSyncFoxPreference() {
  const [enabled, setEnabled] = useState(false)
  useEffect(() => {
    const read = (event?: Event) => {
      if (event instanceof CustomEvent && typeof event.detail === 'boolean') preference = event.detail
      else { try { preference = localStorage.getItem(preferenceKey) !== 'off' } catch { /* Use the in-memory preference. */ } }
      setEnabled(preference)
    }
    read()
    window.addEventListener(preferenceEvent, read)
    window.addEventListener('storage', read)
    return () => { window.removeEventListener(preferenceEvent, read); window.removeEventListener('storage', read) }
  }, [])
  return [enabled, (value: boolean) => {
    setEnabled(value)
    preference = value
    try { localStorage.setItem(preferenceKey, value ? 'on' : 'off') } catch { /* Keep the choice for this visit when storage is unavailable. */ }
    window.dispatchEvent(new CustomEvent(preferenceEvent, { detail: value }))
  }] as const
}
