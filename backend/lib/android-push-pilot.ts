import { createClient } from '@supabase/supabase-js'
import { androidPilotEndsAt, androidPilotIsOpen } from '../../shared/android-push-pilot'
import { currentDay, currentWeek, type PlanWeek } from '../../shared/daily-plans'
import type { NotificationTarget } from '../../shared/notifications'
import { validTimeZone } from '../../shared/onboarding'
import { dateInZone } from '../../shared/progress'

export function pilotDatabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null
}

export function pilotTimeZone(value: unknown) {
  return typeof value === 'string' && validTimeZone(value) ? value : 'Asia/Manila'
}

export function remainingPilotWeeks(zone: string, now = new Date()) {
  return [...new Set([now, new Date(androidPilotEndsAt - 1)].map(date => currentWeek(date, zone)))]
}

export function pilotPlanJobs(week: PlanWeek, zone: string, now: Date) {
  const dates = new Map(
    [now, new Date(androidPilotEndsAt - 1)].map(date => [dateInZone(zone, date), date]),
  )
  const jobs: { key: string; feature: string; minute: number; target: NotificationTarget }[] = []
  for (const [date, instant] of dates) {
    if (week.week !== currentWeek(instant, zone)) continue
    const day = week.days[currentDay(instant, zone)]
    const add = (prefix: string, feature: string, id: string | number, time: string, target: NotificationTarget, lead = 0) => {
      const [hours, minutes] = time.split(':').map(Number)
      jobs.push({ key: `${prefix}:${date}:${id}:${time}`, feature, minute: Math.max(0, hours * 60 + minutes - lead), target: { ...target, date } })
    }
    const workout: NotificationTarget = { page: 'plans', mode: 'workout' }
    const exercises = day.workout.rest ? [] : day.workout.items
    const first = [...exercises].sort((a, b) => a.time.localeCompare(b.time))[0]
    if (first && !first.done) add('start', 'workoutStart', first.id, first.time, workout, 15)
    for (const item of exercises) {
      if (!item.done) add('exercise', 'exercise', item.id, item.time, workout)
    }
    for (const item of day.nutrition.items) {
      if (!item.done) add('meal', 'meal', item.id, item.time, { page: 'plans', mode: 'nutrition' })
    }
    day.water.forEach((glass, index) => {
      if (!glass.done) add('water', 'water', index, glass.time, { page: 'plans', water: true })
    })
  }
  return jobs
}

export async function syncPilotPlan(db: NonNullable<ReturnType<typeof pilotDatabase>>, userId: string, week: PlanWeek, zone: string) {
  const now = new Date()
  if (!androidPilotIsOpen(now.getTime()) || !remainingPilotWeeks(zone, now).includes(week.week)) return
  const result = await db.rpc('sync_android_push_pilot_plan', {
    p_user: userId,
    p_week: week.week,
    p_revision: week.revision,
    p_zone: zone,
    p_jobs: pilotPlanJobs(week, zone, now),
  })
  if (result.error) throw new Error('Closed-app reminders could not sync.')
}
