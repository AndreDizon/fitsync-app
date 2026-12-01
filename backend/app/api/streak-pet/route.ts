import { authenticate } from '../../../lib/auth'
import { readPlaylistBody } from '../../../lib/playlist-body'
import { petIds } from '../../../../shared/streak-pets'
import { completedPetActivities, creditPetActivities } from '../../../lib/streak-pet-activity'
export const dynamic = 'force-dynamic'
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } })
async function run(request: Request, action: string, pet: string | null) {
 const auth = await authenticate(request)
 if (auth.response) return auth.response
 // First establish the lobby and credit daily visits. Baseline existing completions
 // before the first hatch, so old history cannot instantly evolve a new pet.
 const initial = await auth.client!.rpc('streak_pet_action', { action_name: 'refresh', pet_id: null })
 if (initial.error) return json({ error: 'Pet saving is unavailable. Apply 20261201_streak_pets.sql in Supabase, then refresh.' }, 503)
 const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
 if (!serviceKey) return json({ error: 'Pet points need the backend service key. Contact the app administrator.' }, 503)
 const keys: string[] = []
 for (let offset = 0; ; offset += 100) {
  const rows = await auth.client!.from('daily_plan_weeks').select('document').eq('user_id', auth.user!.id).order('week_start').range(offset, offset + 99)
  if (rows.error) return json({ error: 'Your saved activity could not load. Try refreshing pet progress.' }, 503)
  for (const row of rows.data || []) keys.push(...completedPetActivities(row.document, initial.data.today))
  if ((rows.data?.length || 0) < 100) break
 }
 try { await creditPetActivities(auth.user!.id, keys) } catch { return json({ error: 'Pet points could not sync. Refresh to retry safely.' }, 503) }
 const result = await auth.client!.rpc('streak_pet_action', { action_name: action, pet_id: pet })
 if (result.error) {
  if (result.error.code === 'P0001') return json({ error: result.error.message }, 409)
  return json({ error: 'Pet saving is unavailable. Apply 20261201_streak_pets.sql in Supabase, then refresh.' }, 503)
 }
 return json({ userId: auth.user!.id, lobby: result.data })
}
export async function GET(request: Request) { return run(request, 'refresh', null) }
export async function POST(request: Request) {
 const body = await readPlaylistBody(request)
 if (body.response) return body.response
 const value = body.value as { action?: string; pet?: string } | null
 if (!value || !['hatch', 'select'].includes(value.action || '') || !petIds.includes(value.pet as typeof petIds[number])) return json({ error: 'Choose a valid pet action.' }, 400)
 return run(request, value.action!, value.pet!)
}
