'use client'

import { createContext, useCallback, useContext } from 'react'
import { gymRequest } from '@/lib/gym-groups'

export const GymRequestContext = createContext<string | null>(null)

// Capture the gym per callback: in-flight requests cannot switch destinations.
export function useGymRequest() {
  const gymId = useContext(GymRequestContext)
  return useCallback((action: string, doc: Record<string, unknown> = {}, signal?: AbortSignal) => {
    if (!gymId) throw new Error('Choose a gym before continuing.')
    return gymRequest(action, { ...doc, gymId }, signal)
  }, [gymId])
}
