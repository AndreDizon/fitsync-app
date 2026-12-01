'use client'

import { useEffect, useState } from 'react'
import { FileCheck2, ShieldCheck, ExternalLink, RefreshCw } from 'lucide-react'
import { AdminModal, AdminSectionCard } from './gym-admin-primitives'
import { HistoryDateFilter, HistoryPagination } from './gym-history-filter'
import { useConfirmation } from './confirm-dialog'
import '@/app/gym-owner-access.css'

type OwnerRequest = { id: string; user_id: string; business_name: string; address: string; registration_url: string; notes: string; status: 'pending'|'approved'|'rejected'|'revoked'; submitted_at: string; review_note: string; email?: string }
type Access = { isAdmin: boolean; isRoot: boolean; canCreate: boolean; request: OwnerRequest|null }
type Administrator = { user_id: string; email: string; is_root: boolean; created_at: string }
type Documents = { documents: { name: string; url: string }[]; registrationUrl: string }
async function verification<T>(action: string, doc: Record<string, unknown> = {}, signal?: AbortSignal): Promise<T> {
 const read = ['status','list','admins','documents'].includes(action)
 const response = await fetch('/api/gym-verification' + (read ? '?' + new URLSearchParams(Object.entries({action,...doc}).map(([k,v]) => [k,String(v)])) : ''), {
  method: read ? 'GET' : 'POST', cache: 'no-store', signal: signal ? AbortSignal.any([signal,AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000),
  headers: read ? undefined : {'Content-Type':'application/json'}, body: read ? undefined : JSON.stringify({action,doc}),
 })
 const data = await response.json()
 if (!response.ok) throw new Error(data.error || 'Could not load owner verification.')
 return data
}
const date = (value: string) => new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(value))

export function GymOwnerAccess({ onPermission }: { onPermission: (allowed: boolean) => void }) {
 const [access,setAccess] = useState<Access|null>(null), [error,setError] = useState(''), [open,setOpen] = useState(false), [busy,setBusy] = useState(false), [version,setVersion] = useState(0)
 useEffect(() => {
  const abort = new AbortController(); onPermission(false); setError('')
  verification<Access>('status',{},abort.signal).then(value => {if(!abort.signal.aborted){setAccess(value);onPermission(value.canCreate)}}).catch(e => {if(!abort.signal.aborted)setError(e.message)})
  return () => abort.abort()
 },[onPermission,version])
 async function submit(form: HTMLFormElement) {
  setBusy(true);setError('')
  try {
   const response = await fetch('/api/gym-verification',{method:'POST',body:new FormData(form),signal:AbortSignal.timeout(60000)})
   const data = await response.json(); if(!response.ok)throw new Error(data.error || 'Could not submit verification.')
   setAccess(data);onPermission(data.canCreate);setOpen(false)
  } catch(e) {setError((e as Error).message)} finally {setBusy(false)}
 }
 return <section className="gov-access" aria-label="Gym owner verification">
  {error&&!open&&<p className="gg-feedback gg-error" role="alert">{error} <button type="button" onClick={()=>setVersion(v=>v+1)}>Retry verification status</button></p>}
  {!access&&!error&&<p role="status">Checking gym creation access...</p>}
  {access?.isAdmin ? <OwnerReview root={access.isRoot}/> : access && <div className="gov-owner-status" data-status={access.request?.status||'new'}>
   <FileCheck2 size={25} aria-hidden="true"/><div><h3>{access.request?.status==='approved'?'Gym owner verified':access.request?.status==='pending'?'Owner verification pending':access.request?.status==='revoked'?'Gym creation access revoked':'Verify your gym ownership'}</h3>
   <p>{access.request?.status==='approved'?'You can create gyms from this account.':access.request?.status==='pending'?'Your documents are awaiting an administrator’s review. You can still join and use other gyms.':access.request?.status==='revoked'?'Contact a platform administrator about your verification. Existing gyms remain available.':'Submit proof of gym ownership or a public business registration record before creating a gym.'}</p>
   {access.request?.review_note&&<p><strong>Review note:</strong> {access.request.review_note}</p>}</div>
   {(!access.request||access.request.status==='rejected')&&<button type="button" className="gg-primary" onClick={()=>{setError('');setOpen(true)}}>{access.request?'Submit again':'Verify ownership'}</button>}
   {access.request?.status==='pending'&&<button type="button" aria-label="Refresh verification status" onClick={()=>setVersion(v=>v+1)}><RefreshCw size={17}/></button>}
  </div>}
  {open&&<AdminModal title="Verify gym ownership" busy={busy} onClose={()=>setOpen(false)}>
   <form className="gov-form" onSubmit={e=>{e.preventDefault();void submit(e.currentTarget)}}><fieldset disabled={busy}>
    <p>Use documents that connect you to the registered gym. An administrator reviews the evidence before granting gym creation access.</p>
    {error&&<p className="gg-feedback gg-error" role="alert">{error}</p>}
    <label>Registered gym / business name<input name="businessName" required minLength={3} maxLength={100} defaultValue={access?.request?.business_name}/></label>
    <label>Business address<textarea name="address" required minLength={5} maxLength={300} rows={2} defaultValue={access?.request?.address}/></label>
    <label>Public business registration record<input name="registrationUrl" type="url" pattern="https://.*" maxLength={1000} placeholder="https://..." defaultValue={access?.request?.registration_url}/></label>
    <label>Supporting documents<input name="documents" type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp"/></label>
    <p className="gg-small">Provide a public registration link or upload up to 3 PDF/image files (3 MB total). Business permits, registration certificates or ownership/authorization documents may help. Cover unrelated IDs, payment details and sensitive personal information.</p>
    <label>Notes for the reviewer<textarea name="notes" maxLength={1000} rows={3} defaultValue={access?.request?.notes} placeholder="Explain how the record identifies you as the owner or authorized operator."/></label>
    <p className="gg-small">Evidence is private to you and platform administrators. Approval is an administrative review, not government certification.</p>
    <button className="gg-primary" type="submit">{busy?'Submitting...':'Submit for review'}</button>
   </fieldset></form>
  </AdminModal>}
 </section>
}

function OwnerReview({root}: {root:boolean}) {
 const confirm=useConfirmation()
 const [status,setStatus]=useState('pending'),[range,setRange]=useState({from:'',to:''}),[page,setPage]=useState(0),[version,setVersion]=useState(0)
 const [data,setData]=useState<{requests:OwnerRequest[];total:number}>({requests:[],total:0}),[admins,setAdmins]=useState<Administrator[]>([]),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true)
 const [selected,setSelected]=useState<OwnerRequest|null>(null),[documents,setDocuments]=useState<Documents|null>(null),[documentError,setDocumentError]=useState(''),[note,setNote]=useState(''),[email,setEmail]=useState('')
 useEffect(()=>{
  const abort=new AbortController();setLoading(true);setError('')
  Promise.all([verification<{requests:OwnerRequest[];total:number}>('list',{status,page,...range},abort.signal),root?verification<{admins:Administrator[]}>('admins',{},abort.signal):Promise.resolve({admins:[]})])
   .then(([requests,roles])=>{setData(requests);setAdmins(roles.admins);if(page>0&&page*10>=requests.total)setPage(Math.max(0,Math.ceil(requests.total/10)-1))})
   .catch(e=>{if(!abort.signal.aborted){setError(e.message);setData({requests:[],total:0});setAdmins([])}}).finally(()=>{if(!abort.signal.aborted)setLoading(false)})
  return()=>abort.abort()
 },[status,page,range,version,root])
 useEffect(()=>{
  if(!selected)return;const abort=new AbortController();setDocuments(null);setDocumentError('')
  verification<Documents>('documents',{id:selected.id},abort.signal).then(setDocuments).catch(e=>{if(!abort.signal.aborted)setDocumentError(e.message)})
  return()=>abort.abort()
 },[selected])
 async function change(action:string,doc:Record<string,unknown>,success:string) {
  setBusy(true);setError('');setNotice('')
  try {await verification(action,doc);setNotice(success);setSelected(null);setVersion(v=>v+1);return true}
  catch(e){setError((e as Error).message);return false} finally{setBusy(false)}
 }
 return <AdminSectionCard title="Owner verification & access" description="Platform administrators only · Review ownership and grant gym creation access" icon={ShieldCheck}>
  <div className="gov-review">
   <div className="gg-section-heading"><h3>Gym owner requests</h3><button type="button" aria-label="Refresh owner requests" disabled={busy||loading} onClick={()=>setVersion(v=>v+1)}><RefreshCw size={17}/></button></div>
   <p>Review the business record and its connection to the applicant before approving. Approval grants gym creation access; it does not change roles inside existing gyms.</p>
   {error&&<p className="gg-feedback gg-error" role="alert">{error}</p>}{notice&&<p className="gg-feedback" role="status">{notice}</p>}
   <label className="gov-status-filter">Request status<select value={status} onChange={e=>{setStatus(e.target.value);setPage(0)}}>{['pending','approved','rejected','revoked','all'].map(value=><option key={value} value={value}>{value[0].toUpperCase()+value.slice(1)}</option>)}</select></label>
   <HistoryDateFilter label="Submitted date" zone="UTC" value={range} onChange={value=>{setRange(value);setPage(0)}} disabled={busy}/>
   <div className="gov-table" role="region" aria-label="Owner verification requests" tabIndex={0}><table><thead><tr><th>Applicant</th><th>Business</th><th>Submitted</th><th>Status</th><th>Review</th></tr></thead><tbody>
    {loading?<tr><td colSpan={5}>Loading requests...</td></tr>:!data.requests.length?<tr><td colSpan={5}>{error?'Requests could not load.':'No requests match these filters.'}</td></tr>:data.requests.map(row=><tr key={row.id}><td>{row.email}</td><td>{row.business_name}</td><td>{date(row.submitted_at)}</td><td><span className="gov-status" data-status={row.status}>{row.status}</span></td><td><button type="button" disabled={busy} onClick={()=>{setNote('');setSelected(row)}}>Review evidence</button></td></tr>)}
   </tbody></table></div>
   <HistoryPagination page={page} total={data.total} pageSize={10} onChange={setPage} disabled={busy||loading} label="Owner requests pages" previousLabel="Previous" nextLabel="Next" always/>
   {root&&<AdminRoles admins={admins} busy={busy} email={email} onEmail={setEmail} onChange={async(action,value)=>{
    if(!await confirm({title:action==='grant_admin'?'Appoint platform administrator?':'Remove platform administrator?',message:action==='grant_admin'?`${value} will be able to read private ownership documents and approve or revoke gym creation access.`:`${value} will lose platform review access. Roles inside gyms remain unchanged.`,confirmLabel:action==='grant_admin'?'Appoint admin':'Remove admin',destructive:action==='remove_admin'}))return
    if(await change(action,{email:value},'Platform administrator access updated.'))setEmail('')
   }}/>}
  </div>
  {selected&&<AdminModal title="Review gym ownership" size="content" busy={busy} onClose={()=>setSelected(null)}>
   <div className="gov-review-detail"><dl><div><dt>Applicant</dt><dd>{selected.email}</dd></div><div><dt>Business</dt><dd>{selected.business_name}</dd></div><div><dt>Address</dt><dd>{selected.address}</dd></div><div><dt>Submitted</dt><dd>{date(selected.submitted_at)} · {selected.status}</dd></div></dl>
    {selected.notes&&<p><strong>Applicant notes:</strong> {selected.notes}</p>}
    <h3>Submitted evidence</h3><p className="gg-small">Document links expire after two minutes. Reopen this review for fresh links. Files download for review; documents are not displayed publicly.</p>
    {documentError?<p role="alert">{documentError}</p>:!documents?<p role="status">Loading private documents...</p>:<div className="gov-evidence">{documents.registrationUrl&&<a href={documents.registrationUrl} target="_blank" rel="noreferrer">Open public registration record <ExternalLink size={15}/></a>}{documents.documents.map((file,index)=><a key={index} href={file.url} target="_blank" rel="noreferrer">Download {file.name} <ExternalLink size={15}/></a>)}</div>}
    {selected.review_note&&<p><strong>Previous review:</strong> {selected.review_note}</p>}
    {error&&<p className="gg-feedback gg-error" role="alert">{error}</p>}
    {['pending','approved'].includes(selected.status)&&<form className="gov-form" onSubmit={e=>e.preventDefault()}><label>Review note<textarea value={note} minLength={3} maxLength={1000} required rows={3} onChange={e=>setNote(e.target.value)} placeholder="Record what you checked, or explain what is missing."/></label><div className="gg-actions">
     {selected.status==='pending'?<><button className="gg-primary" type="button" disabled={busy||!documents||note.trim().length<3} onClick={()=>void change('review',{id:selected.id,submittedAt:selected.submitted_at,decision:'approved',note},'Owner approved. Gym creation is now available.')}>Approve owner</button><button type="button" disabled={busy||note.trim().length<3} onClick={()=>void change('review',{id:selected.id,submittedAt:selected.submitted_at,decision:'rejected',note},'Request rejected. The applicant can submit again.')}>Reject request</button></>:<button type="button" className="gg-danger" disabled={busy||note.trim().length<3} onClick={()=>void change('review',{id:selected.id,submittedAt:selected.submitted_at,decision:'revoked',note},'Future gym creation access revoked.')}>Revoke creation access</button>}
    </div></form>}
   </div>
  </AdminModal>}
 </AdminSectionCard>
}

function AdminRoles({admins,busy,email,onEmail,onChange}:{admins:Administrator[];busy:boolean;email:string;onEmail:(value:string)=>void;onChange:(action:string,email:string)=>Promise<void>}) {
 const [range,setRange]=useState({from:'',to:''}),[page,setPage]=useState(0)
 const filtered=admins.filter(row=>(!range.from||row.created_at.slice(0,10)>=range.from)&&(!range.to||row.created_at.slice(0,10)<=range.to))
 const currentPage=Math.min(page,Math.max(0,Math.ceil(filtered.length/10)-1))
 return <section className="gov-roles"><h3>Platform administrators</h3><p>Only you, the root administrator, can appoint or remove platform administrators. Verified gym owners are listed in the Approved requests filter above.</p>
  <form className="gov-form" onSubmit={e=>{e.preventDefault();void onChange('grant_admin',email)}}><label>Verified account email<input type="email" required maxLength={254} value={email} onChange={e=>onEmail(e.target.value)}/></label><button type="submit" disabled={busy} className="gg-primary">Appoint administrator</button></form>
  <HistoryDateFilter label="Appointed date" zone="UTC" value={range} onChange={value=>{setRange(value);setPage(0)}}/>
  <div className="gov-table" role="region" aria-label="Platform administrators" tabIndex={0}><table><thead><tr><th>Account</th><th>Role</th><th>Appointed</th><th>Actions</th></tr></thead><tbody>{filtered.slice(currentPage*10,currentPage*10+10).map(row=><tr key={row.user_id}><td>{row.email}</td><td>{row.is_root?'Root admin':'Admin'}</td><td>{date(row.created_at)}</td><td>{row.is_root?'Protected':<button type="button" disabled={busy} onClick={()=>void onChange('remove_admin',row.email)}>Remove admin</button>}</td></tr>)}{!filtered.length&&<tr><td colSpan={4}>No administrators match these dates.</td></tr>}</tbody></table></div>
  <HistoryPagination page={currentPage} total={filtered.length} pageSize={10} onChange={setPage} label="Administrator pages" previousLabel="Previous" nextLabel="Next" always/>
 </section>
}
