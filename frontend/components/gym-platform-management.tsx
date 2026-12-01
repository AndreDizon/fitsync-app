'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Building2, FileCheck2, RefreshCw, Users } from 'lucide-react'
import { AdminModal } from './gym-admin-primitives'
import { HistoryDateFilter, HistoryPagination } from './gym-history-filter'
import { useConfirmation } from './confirm-dialog'
import { AdminRoles, OwnerReview, verification, type Access, type Administrator } from './gym-owner-access'

type Membership = { gym_id:string; user_id:string; gym_name:string; email:string; role:string; joined_at:string }
type Community = { id:string; name:string; owner_email:string; member_count:number; created_at:string }
const formatDate = (value:string) => new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(value))

export function GymPlatformManagement({onBack}:{onBack:()=>void}) {
 const [access,setAccess]=useState<Access|null>(null),[error,setError]=useState(''),[version,setVersion]=useState(0)
 const [tab,setTab]=useState<'requests'|'users'|'gyms'>('requests')
 const heading=useRef<HTMLHeadingElement>(null)
 useEffect(()=>{heading.current?.focus({preventScroll:true});heading.current?.scrollIntoView({block:'start',behavior:'instant'})},[])
 useEffect(()=>{const abort=new AbortController();setError('');verification<Access>('status',{},abort.signal).then(value=>{if(!abort.signal.aborted)setAccess(value)}).catch(e=>{if(!abort.signal.aborted)setError(e.message)});return()=>abort.abort()},[version])
 return <section className="sc-gyms gov-workspace" aria-labelledby="platform-management-title">
  <button type="button" className="gg-back" onClick={onBack}><ArrowLeft size={17}/>Back to gyms</button>
  <header className="gg-heading"><div><p className="gov-eyebrow">Platform administration</p><h2 id="platform-management-title" ref={heading} tabIndex={-1}>Owner verification &amp; access</h2><p>Review ownership and manage access across FitSync gyms.</p></div></header>
  {error?<p role="alert" className="gg-feedback gg-error">{error} <button type="button" onClick={()=>setVersion(v=>v+1)}>Retry</button></p>:!access?<p role="status">Checking administrator access...</p>:!access.isAdmin?<p role="alert">Platform administrator access is required.</p>:<>
   <nav className="gov-workspace-nav" aria-label="Platform management">
    <button type="button" aria-current={tab==='requests'?'page':undefined} onClick={()=>setTab('requests')}><FileCheck2 size={18}/>Owner requests</button>
    {access.isRoot&&<><button type="button" aria-current={tab==='users'?'page':undefined} onClick={()=>setTab('users')}><Users size={18}/>User management</button><button type="button" aria-current={tab==='gyms'?'page':undefined} onClick={()=>setTab('gyms')}><Building2 size={18}/>Gym communities</button></>}
   </nav>
   <div className="gov-workspace-content" key={tab}>
    {tab==='requests'?<OwnerReview/>:access.isRoot&&tab==='users'?<><PlatformAdministrators/><PlatformRecords kind="memberships"/></>:access.isRoot&&tab==='gyms'?<PlatformRecords kind="gyms"/>:null}
   </div>
  </>}
 </section>
}

function PlatformAdministrators() {
 const confirm=useConfirmation()
 const [admins,setAdmins]=useState<Administrator[]>([]),[email,setEmail]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[version,setVersion]=useState(0),[loading,setLoading]=useState(true)
 useEffect(()=>{const abort=new AbortController();setLoading(true);verification<{admins:Administrator[]}>('admins',{},abort.signal).then(data=>{if(!abort.signal.aborted)setAdmins(data.admins)}).catch(e=>{if(!abort.signal.aborted)setError(e.message)}).finally(()=>{if(!abort.signal.aborted)setLoading(false)});return()=>abort.abort()},[version])
 async function change(action:string,value:string) {
  if(busy)return
  if(!await confirm({title:action==='grant_admin'?'Appoint platform administrator?':'Remove platform administrator?',message:action==='grant_admin'?`${value} will be able to read private ownership evidence and approve requests.`:`${value} will lose platform administrator permissions. Their FitSync account and gym roles will stay unchanged.`,confirmLabel:action==='grant_admin'?'Appoint admin':'Remove admin',destructive:action==='remove_admin'}))return
  setBusy(true);setError('');setNotice('')
  try{await verification(action,{email:value});setNotice('Administrator access updated.');setEmail('');setVersion(v=>v+1)}catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 return <section className="gov-review gov-management-section" aria-label="Platform administrator access">
  {error&&<p role="alert" className="gg-feedback gg-error">{error}</p>}{notice&&<p role="status" className="gg-feedback">{notice}</p>}
  {loading?<p role="status">Loading administrators...</p>:<AdminRoles admins={admins} busy={busy} email={email} onEmail={setEmail} onChange={change}/>}
 </section>
}

function PlatformRecords({kind}:{kind:'memberships'|'gyms'}) {
 const confirm=useConfirmation(),isMembership=kind==='memberships'
 const [rows,setRows]=useState<(Membership|Community)[]>([]),[total,setTotal]=useState(0),[page,setPage]=useState(0),[range,setRange]=useState({from:'',to:''}),[version,setVersion]=useState(0)
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const [selected,setSelected]=useState<Membership|Community|null>(null),[reason,setReason]=useState(''),[confirmation,setConfirmation]=useState('')
 useEffect(()=>{const abort=new AbortController();setLoading(true);setError('')
  verification<{memberships?:Membership[];gyms?:Community[];total:number}>(kind,{page,...range},abort.signal).then(data=>{if(abort.signal.aborted)return;setRows(data.memberships||data.gyms||[]);setTotal(data.total);if(page>0&&page*10>=data.total)setPage(Math.max(0,Math.ceil(data.total/10)-1))}).catch(e=>{if(!abort.signal.aborted){setError(e.message);setRows([]);setTotal(0)}}).finally(()=>{if(!abort.signal.aborted)setLoading(false)})
  return()=>abort.abort()
 },[kind,page,range,version])
 async function remove() {
  if(!selected||busy)return
  const name='gym_name' in selected?selected.gym_name:selected.name
  if(!await confirm({title:isMembership?'Remove gym membership?':'Delete gym community?',message:isMembership?`Remove ${'email' in selected?selected.email:''} from ${name}? Their account and other gyms will stay available. Active plan coverage in this gym will be cancelled; recorded financial history will remain.`:`Permanently delete ${name}, including its memberships, discussions, attendance, plans and payment records? FitSync accounts and other gyms will remain. This cannot be undone.`,confirmLabel:isMembership?'Remove membership':'Delete gym',destructive:true}))return
  setBusy(true);setError('')
  try{await verification(isMembership?'remove_membership':'delete_gym',{gymId:'gym_id' in selected?selected.gym_id:selected.id,...('user_id' in selected?{userId:selected.user_id}:{}),reason,confirmation});setSelected(null);setNotice(isMembership?'Gym membership removed.':'Gym community deleted.');setVersion(v=>v+1)}catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 function choose(row:Membership|Community){setSelected(row);setReason('');setConfirmation('');setError('');setNotice('')}
 return <section className="gov-review gov-management-section" aria-label={isMembership?'Gym memberships':'Gym communities'}>
  <div className="gg-section-heading"><div><h3>{isMembership?'Gym memberships':'Gym communities'}</h3><p>{isMembership?'Remove a membership from one gym. Owners must transfer ownership first.':'Review gyms across the platform. Deletion removes the entire gym and its records.'}</p></div><button type="button" aria-label={`Refresh ${kind}`} disabled={busy||loading} onClick={()=>setVersion(v=>v+1)}><RefreshCw size={17}/></button></div>
  {error&&!selected&&<p role="alert" className="gg-feedback gg-error">{error}</p>}{notice&&<p role="status" className="gg-feedback">{notice}</p>}
  <HistoryDateFilter label={isMembership?'Joined date':'Created date'} zone="UTC" value={range} onChange={value=>{setRange(value);setPage(0)}} disabled={busy}/>
  <div className="gov-table" role="region" aria-label={isMembership?'Gym membership records':'Gym community records'} tabIndex={0}><table><thead><tr><th>{isMembership?'Account':'Gym'}</th><th>{isMembership?'Gym':'Owner'}</th><th>{isMembership?'Role':'Members'}</th><th>{isMembership?'Joined':'Created'}</th><th>Actions</th></tr></thead><tbody>
   {loading?<tr><td colSpan={5}>Loading records...</td></tr>:!rows.length?<tr><td colSpan={5}>{error?'Records could not load.':'No records match these dates.'}</td></tr>:rows.map(row=>'gym_id' in row?<tr key={`${row.gym_id}:${row.user_id}`}><td>{row.email}</td><td>{row.gym_name}</td><td>{row.role==='owner'?'Gym owner':row.role==='staff'?'Staff':'Member'}</td><td>{formatDate(row.joined_at)}</td><td>{row.role==='owner'?<span className="gg-small">Ownership protected</span>:<button className="gg-danger" type="button" disabled={busy} onClick={()=>choose(row)}>Remove membership</button>}</td></tr>:<tr key={row.id}><td>{row.name}</td><td>{row.owner_email}</td><td>{row.member_count}</td><td>{formatDate(row.created_at)}</td><td><button type="button" className="gg-danger" disabled={busy} onClick={()=>choose(row)}>Delete gym</button></td></tr>)}
  </tbody></table></div>
  <HistoryPagination page={page} total={total} pageSize={10} onChange={setPage} disabled={busy||loading} label={`${kind} pages`} previousLabel="Previous" nextLabel="Next" always/>
  {selected&&<AdminModal title={isMembership?'Remove gym membership':'Delete gym community'} busy={busy} onClose={()=>setSelected(null)}><form className="gov-form" onSubmit={e=>{e.preventDefault();void remove()}}>
   <p>{'gym_name' in selected?`${selected.email} · ${selected.gym_name}`:selected.name}</p>
   {error&&<p role="alert" className="gg-feedback gg-error">{error}</p>}
   {!isMembership&&'name' in selected&&<label>Type the gym name to confirm<input required value={confirmation} onChange={e=>setConfirmation(e.target.value)} autoComplete="off"/><span className="gg-small">This permanently deletes this gym and its records.</span></label>}
   <label>Reason<textarea required minLength={3} maxLength={1000} rows={3} value={reason} onChange={e=>setReason(e.target.value)}/></label>
   <button type="submit" className="gg-danger" disabled={busy||reason.trim().length<3||(!isMembership&&'name' in selected&&confirmation!==selected.name)}>{busy?'Saving...':isMembership?'Remove membership':'Delete gym'}</button>
  </form></AdminModal>}
 </section>
}
