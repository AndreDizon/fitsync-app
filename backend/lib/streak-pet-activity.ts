import { createClient } from '@supabase/supabase-js'
import { parsePlanWeek } from '../../shared/daily-plans'

export function completedPetActivities(document: unknown, today: string) {
 const week = parsePlanWeek(document), keys: string[] = []
 if (!week) return keys
 week.days.forEach((day, i) => {
  const date = new Date(week.week + 'T12:00:00Z'); date.setUTCDate(date.getUTCDate() + i)
  const key = date.toISOString().slice(0, 10)
  if (key > today) return
  for (const kind of ['workout', 'nutrition'] as const) day[kind].items.forEach(item => { if (item.done) keys.push(key + ':' + kind + ':' + item.id) })
  day.water.forEach((glass, index) => { if (glass.done) keys.push(key + ':water:' + index) })
 })
 return keys
}
export async function creditPetActivities(owner: string, keys: string[]) {
 const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
 if (!serviceKey) throw new Error('Pet points need the backend service key.')
 const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
 for (let i = 0; i < Math.max(1, keys.length); i += 500) {
  const result = await admin.rpc('credit_streak_pet_activity', { owner_id: owner, activity_keys: keys.slice(i, i + 500) })
  if (result.error) throw new Error('Pet points could not sync. Refresh to retry safely.')
 }
}
