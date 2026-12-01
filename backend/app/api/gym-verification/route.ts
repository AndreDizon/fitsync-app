import { authenticate } from '../../../lib/auth'
import { readPlaylistBody } from '../../../lib/playlist-body'

export const dynamic = 'force-dynamic'
const bucket = 'gym-owner-evidence'
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
const failure = (message: string, code?: string) => json({ error: code === 'PGRST202' || code === '42P01' || code === 'PGRST205' ? 'Gym administration is not configured yet. Apply the owner-verification and platform-management migrations.' : message }, code === 'PGRST202' || code === '42P01' || code === 'PGRST205' ? 503 : 400)

export async function GET(request: Request) {
 const auth = await authenticate(request)
 if (auth.response) return auth.response
 const params = new URL(request.url).searchParams, action = params.get('action') || 'status'
 if (action === 'documents') {
  const record = await auth.client!.from('gym_owner_requests').select('evidence,registration_url').eq('id', params.get('id') || '').maybeSingle()
  if (record.error) return failure('Could not load this request.', record.error.code)
  if (!record.data) return json({ error: 'Request not found or access denied.' }, 404)
  const documents: { name: string; url: string }[] = []
  for (const file of record.data.evidence as { path: string; name: string }[]) {
   // RLS checks requester ownership or current platform-admin access.
   const result = await auth.client!.storage.from(bucket).createSignedUrl(file.path, 120, { download: file.name })
   if (result.error || !result.data) return json({ error: 'Could not open the document. Please retry.' }, 503)
   documents.push({ name: file.name, url: result.data.signedUrl })
  }
  return json({ documents, registrationUrl: record.data.registration_url })
 }
 if (!['status', 'list', 'admins', 'gyms'].includes(action)) return json({ error: 'Invalid action.' }, 400)
 const result = await auth.client!.rpc(action === 'gyms' ? 'gym_platform_management' : 'gym_owner_verification', { action, doc: Object.fromEntries(params) })
 if (result.error) return failure(result.error.message, result.error.code)
 return json(result.data)
}

export async function POST(request: Request) {
 const auth = await authenticate(request)
 if (auth.response) return auth.response
 if (request.headers.get('content-type')?.startsWith('multipart/form-data')) {
  const uploaded: string[] = []
  try {
   // Keep the entire request below common serverless body limits. Bound streams,
   // rather than trusting a potentially absent or forged Content-Length header.
   const reader = request.body?.getReader()
   if (!reader) return json({ error: 'Choose evidence or a registration link.' }, 400)
   const chunks: Uint8Array[] = []; let size = 0
   try { while (true) { const part = await reader.read(); if (part.done) break; size += part.value.byteLength; if (size > 3_300_000) { await reader.cancel(); return json({ error: 'Keep all documents together below 3 MB.' }, 413) } chunks.push(part.value) } } finally { reader.releaseLock() }
   const body = Buffer.concat(chunks)
   const form = await new Response(body, { headers: { 'Content-Type': request.headers.get('content-type')! } }).formData()
   const status = await auth.client!.rpc('gym_owner_verification', { action: 'status', doc: {} })
   if (status.error) return failure(status.error.message, status.error.code)
   if (status.data.request && status.data.request.status !== 'rejected') return json({ error: 'Your request is already pending, approved or revoked.' }, 409)
   const files = form.getAll('documents').filter((value): value is File => value instanceof File && value.size > 0)
   if (files.length > 3 || files.reduce((sum, file) => sum + file.size, 0) > 3_145_728) return json({ error: 'Attach up to three documents, totalling no more than 3 MB.' }, 400)
   const evidence: { path: string; name: string }[] = []
   for (const file of files) {
    const bytes = Buffer.from(await file.arrayBuffer())
    const type = bytes.subarray(0, 5).toString() === '%PDF-' ? ['pdf', 'application/pdf'] : bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? ['jpg', 'image/jpeg'] : bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? ['png', 'image/png'] : bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP' ? ['webp', 'image/webp'] : null
    if (!type) throw new Error('Choose a PDF, JPEG, PNG or WebP document.')
    const path = `${auth.user!.id}/${crypto.randomUUID()}.${type[0]}`
    const result = await auth.client!.storage.from(bucket).upload(path, bytes, { contentType: type[1], upsert: false, cacheControl: '0' })
    if (result.error) throw new Error('Document upload failed. Check owner-verification setup and retry.')
    uploaded.push(path); evidence.push({ path, name: file.name.replace(/[\x00-\x1f\x7f/\\]/g, '_').slice(0, 160) || `Evidence.${type[0]}` })
   }
   const result = await auth.client!.rpc('gym_owner_verification', { action: 'submit', doc: { businessName: form.get('businessName'), address: form.get('address'), registrationUrl: form.get('registrationUrl') || '', notes: form.get('notes') || '', evidence } })
   if (result.error) throw new Error(result.error.message)
   return json(result.data, 201)
  } catch (error) {
   if (uploaded.length) await auth.client!.storage.from(bucket).remove(uploaded)
   return json({ error: error instanceof Error ? error.message : 'Could not submit your request.' }, 400)
  }
 }
 const parsed = await readPlaylistBody(request)
 if (parsed.response) return parsed.response
 const body = parsed.value as { action?: string; doc?: unknown } | null
 if (!body || !['review', 'add_admin', 'remove_admin', 'delete_gym'].includes(body.action || '') || !body.doc || typeof body.doc !== 'object' || Array.isArray(body.doc)) return json({ error: 'Invalid verification action.' }, 400)
 if (body.action === 'add_admin') {
  const result = await auth.client!.rpc('gym_appoint_platform_admin', { doc: body.doc })
  if (result.error?.code === 'PGRST202') return json({ error: 'Apply the platform administrator appointment migration to enable this action.' }, 503)
  if (result.error) return failure(result.error.message, result.error.code)
  return json(result.data)
 }
 const result = await auth.client!.rpc(body.action === 'delete_gym' ? 'gym_platform_management' : 'gym_owner_verification', { action: body.action, doc: body.doc })
 if (result.error) return failure(result.error.message, result.error.code)
 return json(result.data)
}
