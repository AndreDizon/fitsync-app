import type { NotificationFeature } from './notifications'

export const androidPilotStartsAt = Date.parse('2026-12-02T00:00:00+08:00')
export const androidPilotEndsAt = Date.parse('2026-12-03T00:00:00+08:00')
export const androidPilotFeatures = ['workoutStart', 'exercise', 'meal', 'water', 'gym', 'like', 'comment'] as const satisfies readonly NotificationFeature[]
export type AndroidPilotFeature = typeof androidPilotFeatures[number]

export function androidPilotIsOpen(now = Date.now()) {
  return now >= androidPilotStartsAt && now < androidPilotEndsAt
}
