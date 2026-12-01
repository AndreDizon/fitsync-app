'use client'

import { useEffect, useState } from 'react'
import { ArrowRight, FileCheck2, FileText, ShieldCheck, ExternalLink, RefreshCw, Upload, UserPlus } from 'lucide-react'
import { AdminModal } from './gym-admin-primitives'
import { HistoryDateFilter, HistoryPagination } from './gym-history-filter'
import '@/app/gym-owner-access.css'

type OwnerRequest = { id: string; user_id: string; business_name: string; address: string; registration_url: string; notes: string; status: 'pending'|'approved'|'rejected'|'revoked'; submitted_at: string; review_note: string; email?: string }
export type Access = { isAdmin: boolean; isRoot: boolean; canCreate: boolean; request: OwnerRequest|null }
export type Administrator = { user_id: string; email: string; is_root: boolean; created_at: string }
type Documents = { documents: { name: string; url: string }[]; registrationUrl: string }
export async function verification<T>(action: string, doc: Record<string, unknown> = {}, signal?: AbortSignal): Promise<T> {
 const read = ['status','list','admins','documents','memberships','gyms'].includes(action)
 const response = await fetch('/api/gym-verification' + (read ? '?' + new URLSearchParams(Object.entries({action,...doc}).map(([k,v]) => [k,String(v)])) : ''), {
  method: read ? 'GET' : 'POST', cache: 'no-store', signal: signal ? AbortSignal.any([signal,AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000),
  headers: read ? undefined : {'Content-Type':'application/json'}, body: read ? undefined : JSON.stringify({action,doc}),
 })
 const data = await response.json()
 if (!response.ok) throw new Error(data.error || 'Could not load owner verification.')
 return data
}
const date = (value: string) => new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(value))
const evidenceTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
const maxEvidenceBytes = 3 * 1024 * 1024
const maxEvidenceFiles = 3
const evidenceSize = (bytes: number) => bytes >= 1024 * 1024
 ? `${(bytes / (1024 * 1024)).toFixed(2)} MB`
 : bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`

export function GymOwnerAccess({ onPermission, onOpenManagement }: { onPermission: (allowed: boolean) => void; onOpenManagement: () => void }) {
 const [access,setAccess] = useState<Access|null>(null), [error,setError] = useState(''), [open,setOpen] = useState(false), [busy,setBusy] = useState(false), [version,setVersion] = useState(0)
 const [files, setFiles] = useState<File[]>([])
 const [fileError, setFileError] = useState('')
 const [showLink, setShowLink] = useState(false)
 const [registrationLink, setRegistrationLink] = useState('')
 const [linkError, setLinkError] = useState('')
 const fileBytes = files.reduce((sum, file) => sum + file.size, 0)
 useEffect(() => {
  const abort = new AbortController(); onPermission(false); setError('')
  verification<Access>('status',{},abort.signal).then(value => {if(!abort.signal.aborted){setAccess(value);onPermission(value.canCreate)}}).catch(e => {if(!abort.signal.aborted)setError(e.message)})
  return () => abort.abort()
 },[onPermission,version])
 function openApplication() {
  setError('')
  setFiles([])
  setFileError('')
  setShowLink(Boolean(access?.request?.registration_url))
  setRegistrationLink(access?.request?.registration_url ?? '')
  setLinkError('')
  setOpen(true)
 }
 function addFiles(selected: File[]) {
  if (!selected.length) return
  const next = [...files]
  for (const file of selected) {
   if (!file.size) return setFileError(`“${file.name}” is empty. Choose a file with content.`)
   const knownType = evidenceTypes.includes(file.type) ||
    ((!file.type || file.type === 'application/octet-stream') && /\.(pdf|jpe?g|png|webp)$/i.test(file.name))
   if (!knownType) return setFileError(`“${file.name}” is unsupported. Choose a PDF, JPG, PNG or WebP file.`)
   if (!next.some(item => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified)) next.push(file)
  }
  if (next.length > maxEvidenceFiles) return setFileError('Choose up to three files. Remove a selected file or choose fewer files.')
  if (next.reduce((sum, file) => sum + file.size, 0) > maxEvidenceBytes) {
   return setFileError('The files are over 3 MB combined. Remove a file or choose a smaller one.')
  }
  setFiles(next)
  setFileError('')
  setError('')
 }
 async function submit(form: HTMLFormElement) {
  const body = new FormData(form)
  const link = String(body.get('registrationUrl') ?? '').trim().replace(/^https:/i, 'https:')
  setError('')
  setLinkError('')
  if (link && (!/^https:\/\/\S+$/.test(link) || !URL.canParse(link))) {
   setLinkError('Enter a public HTTPS link, or remove it to submit with your documents.')
   form.querySelector<HTMLInputElement>('[name="registrationUrl"]')?.focus()
   return
  }
  if (!link && !files.length) {
   setError('Add a supporting document or a public registration link to submit.')
   return
  }
  body.set('registrationUrl', link)
  files.forEach(file => body.append('documents', file))
  setBusy(true);setError('')
  try {
   const response = await fetch('/api/gym-verification',{method:'POST',body,signal:AbortSignal.timeout(60000)})
   const data = await response.json().catch(() => null)
   if(!response.ok || !data)throw new Error(data?.error || 'Could not submit verification. Please try again.')
   setAccess(data);onPermission(data.canCreate);setOpen(false)
  } catch(e) {setError((e as Error).message)} finally {setBusy(false)}
 }
 return <section className="gov-access" aria-label="Gym owner verification">
  {error&&!open&&<p className="gg-feedback gg-error" role="alert">{error} <button type="button" onClick={()=>setVersion(v=>v+1)}>Retry verification status</button></p>}
  {!access&&!error&&<p role="status">Checking gym creation access...</p>}
  {access?.isAdmin ? <div className="gov-management-entry"><ShieldCheck size={28} aria-hidden="true"/><div><h3>Owner verification &amp; access</h3><p>Review ownership requests{access.isRoot?' and manage platform access and gym memberships.':'.'}</p></div><button className="gg-primary" type="button" onClick={onOpenManagement}>Open management <ArrowRight size={17} aria-hidden="true"/></button></div> : access && <div className="gov-owner-status" data-status={access.request?.status||'new'}>
   <FileCheck2 size={25} aria-hidden="true"/><div><h3>{access.request?.status==='approved'?'Gym owner verified':access.request?.status==='pending'?'Owner verification pending':access.request?.status==='revoked'?'Gym creation access revoked':'Verify your gym ownership'}</h3>
   <p>{access.request?.status==='approved'?'You can create gyms from this account.':access.request?.status==='pending'?'Your documents are awaiting an administrator’s review. You can still join and use other gyms.':access.request?.status==='revoked'?'Contact a platform administrator about your verification. Existing gyms remain available.':'Submit proof of gym ownership or a public business registration record before creating a gym.'}</p>
   {access.request?.review_note&&<p><strong>Review note:</strong> {access.request.review_note}</p>}</div>
   {(!access.request||access.request.status==='rejected')&&<button type="button" className="gg-primary" onClick={openApplication}>{access.request?'Submit again':'Verify ownership'}</button>}
   {access.request?.status==='pending'&&<button type="button" aria-label="Refresh verification status" onClick={()=>setVersion(v=>v+1)}><RefreshCw size={17}/></button>}
  </div>}
  {open&&<AdminModal title="Verify gym ownership" busy={busy} onClose={()=>setOpen(false)}>
   <form className="gov-form" onSubmit={e=>{e.preventDefault();void submit(e.currentTarget)}}><fieldset disabled={busy}>
    <p>Use documents that connect you to the registered gym. An administrator reviews the evidence before granting gym creation access.</p>
    {error&&<p className="gg-feedback gg-error" role="alert">{error}</p>}
    <label>Registered gym / business name<input name="businessName" required minLength={3} maxLength={100} defaultValue={access?.request?.business_name}/></label>
    <label>Business address<textarea name="address" required minLength={5} maxLength={300} rows={2} defaultValue={access?.request?.address}/></label>
    <div className="gov-upload">
     <label className="gov-file-picker">
      <input type="file" multiple accept={evidenceTypes.join(',')} aria-label="Add supporting documents" aria-describedby="gov-file-help" onChange={e=>{
       addFiles(Array.from(e.currentTarget.files ?? []))
       e.currentTarget.value = ''
      }}/>
      <span className="gov-file-button"><Upload size={17} aria-hidden="true"/> {files.length ? 'Add more documents' : 'Add supporting documents'}</span>
     </label>
     <p id="gov-file-help" className="gg-small">PDF, JPG, PNG or WebP. Up to 3 files, 3 MB combined. You can also provide a public registration link below.</p>
     {files.length > 0 && <ul className="gov-file-list" aria-label="Selected documents">{files.map((file, index) =>
      <li key={index}><FileText size={17} aria-hidden="true"/><span>{file.name}<small>{evidenceSize(file.size)}</small></span>
       <button type="button" aria-label={`Remove ${file.name}`} onClick={()=>{
        setFiles(files.filter((_, position) => position !== index))
        setFileError('')
       }}>Remove</button>
      </li>)}</ul>}
     <p className="gg-small gov-file-status" role="status">{files.length > 0 && `${files.length} of 3 files selected · ${evidenceSize(fileBytes)} total`}</p>
     {fileError && <p className="gg-feedback gg-error" role="alert">{fileError}</p>}
    </div>
    <div className="gov-link">
     {showLink && <label>Public registration link (optional)<input name="registrationUrl" type="text" inputMode="url" maxLength={1000} placeholder="https://..." value={registrationLink} aria-invalid={Boolean(linkError)} aria-describedby={linkError ? 'gov-link-error' : undefined} onChange={e=>{
      setRegistrationLink(e.target.value)
      setLinkError('')
     }}/></label>}
     {linkError && <p id="gov-link-error" className="gg-feedback gg-error" role="alert">{linkError}</p>}
     <button type="button" onClick={()=>{
      if (showLink) setRegistrationLink('')
      setShowLink(!showLink)
      setLinkError('')
     }}>{showLink ? 'Remove registration link' : 'Add a public registration link (optional)'}</button>
    </div>
    <label>Notes for the reviewer<textarea name="notes" maxLength={1000} rows={3} defaultValue={access?.request?.notes} placeholder="Explain how the record identifies you as the owner or authorized operator."/></label>
    <p className="gg-small">Evidence is private to you and platform administrators. Cover unrelated IDs, payment details and sensitive personal information before uploading.</p>
    <button className="gg-primary" type="submit">{busy?'Submitting...':'Submit for review'}</button>
   </fieldset></form>
  </AdminModal>}
 </section>
}

export function OwnerReview() {
 const [status,setStatus]=useState('pending'),[range,setRange]=useState({from:'',to:''}),[page,setPage]=useState(0),[version,setVersion]=useState(0)
 const [data,setData]=useState<{requests:OwnerRequest[];total:number}>({requests:[],total:0}),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true)
 const [selected,setSelected]=useState<OwnerRequest|null>(null),[documents,setDocuments]=useState<Documents|null>(null),[documentError,setDocumentError]=useState(''),[note,setNote]=useState('')
 useEffect(()=>{
  const abort=new AbortController();setLoading(true);setError('')
  verification<{requests:OwnerRequest[];total:number}>('list',{status,page,...range},abort.signal)
   .then(requests=>{if(abort.signal.aborted)return;setData(requests);if(page>0&&page*10>=requests.total)setPage(Math.max(0,Math.ceil(requests.total/10)-1))})
   .catch(e=>{if(!abort.signal.aborted){setError(e.message);setData({requests:[],total:0})}}).finally(()=>{if(!abort.signal.aborted)setLoading(false)})
  return()=>abort.abort()
 },[status,page,range,version])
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
 return <>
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
 </>
}

export function AdminRoles({admins,busy,onChange}:{admins:Administrator[];busy:boolean;onChange:(action:'add_admin'|'remove_admin',email:string)=>Promise<boolean>}) {
 const [range,setRange]=useState({from:'',to:''}),[page,setPage]=useState(0)
 const [email,setEmail]=useState('')
 const filtered=admins.filter(row=>(!range.from||row.created_at.slice(0,10)>=range.from)&&(!range.to||row.created_at.slice(0,10)<=range.to))
 const currentPage=Math.min(page,Math.max(0,Math.ceil(filtered.length/10)-1))
 return <section className="gov-roles"><h3>Platform administrators</h3><p>Platform administrators review gym owner requests. Only the root administrator can add or remove administrators.</p>
  <form className="gov-form" onSubmit={async e=>{
   e.preventDefault()
   if(await onChange('add_admin',email.trim())){
    setEmail('')
    setRange({from:'',to:''})
    setPage(0)
   }
  }}><fieldset disabled={busy}>
   <label>Verified FitSync account email<input type="email" autoComplete="off" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>
   <div className="gg-actions"><button className="gg-primary" type="submit" disabled={!email.trim()}><UserPlus size={17} aria-hidden="true"/>Add admin</button></div>
  </fieldset></form>
  <HistoryDateFilter label="Appointed date" zone="UTC" value={range} onChange={value=>{setRange(value);setPage(0)}}/>
  <div className="gov-table" role="region" aria-label="Platform administrators" tabIndex={0}><table><thead><tr><th>Account</th><th>Role</th><th>Appointed</th><th>Actions</th></tr></thead><tbody>{filtered.slice(currentPage*10,currentPage*10+10).map(row=><tr key={row.user_id}><td>{row.email}</td><td>{row.is_root?'Root admin':'Admin'}</td><td>{date(row.created_at)}</td><td>{row.is_root?'Protected':<button type="button" disabled={busy} onClick={()=>void onChange('remove_admin',row.email)}>Remove admin</button>}</td></tr>)}{!filtered.length&&<tr><td colSpan={4}>No administrators match these dates.</td></tr>}</tbody></table></div>
  <HistoryPagination page={currentPage} total={filtered.length} pageSize={10} onChange={setPage} label="Administrator pages" previousLabel="Previous" nextLabel="Next" always/>
 </section>
}
