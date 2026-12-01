'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, CalendarDays, ClipboardList, Building2, Check, ChevronDown, Copy, Crown, LogOut, Plus, RefreshCw, Search, ShieldCheck, Trash2, Users } from 'lucide-react'
import { usePlanAccount } from '@/lib/playlist-account'
import { useConfirmation } from './confirm-dialog'
import { AdminModal } from './gym-admin-primitives'
import { GymOwnerAccess } from './gym-owner-access'
import { GymPlatformManagement } from './gym-platform-management'
import { GymAdminSettings } from './gym-admin-settings'
import { GymCommunityTools } from './gym-community-tools'
import { gymRequest, type Gym, type GymMembership as Membership, type GymTab } from '@/lib/gym-groups'
import { GymGuidance } from './gym-management-tools'
import { HistoryPagination } from './gym-history-filter'
import { GymRequestContext } from './gym-request-context'
import '@/app/gym-groups.css'

const membershipPageSize = 3
// The gym directory RPC returns six results per page.
const directoryPageSize = 6

export function GymGroupsCard({onOpen}:{onOpen:()=>void}){
  const features = [
    {Icon:Users, category:'Your community', detail:'Welcome, rules and your gym team', title:'Find your people. Feel at home.', body:'Find a gym by name or join code. Meet the team and read the welcome message and rules before your first visit.', note:'Join or create multiple gym communities'},
    {Icon:CalendarDays, category:'Visits & activities', detail:'Check-ins, events and group sessions', title:'Show up and train together.', body:'Check in when you arrive, check out when you leave, and reserve a place at an event or group session.', note:'Schedules follow your gym’s time zone'},
    {Icon:ClipboardList, category:'Plans & membership', detail:'Available plans and coverage dates', title:'Keep your next steps clear.', body:'Compare plans, review your membership dates and ask staff about renewals. Chat with your gym and share workout playlists.', note:'Your personal health records stay private'},
  ]
  return <section id="sc-community-gyms" className="sc-gyms-overview sc-designed-overview" aria-labelledby="sc-gyms-title">
    <header className="sc-editorial-section-heading"><div><h3 id="sc-gyms-title"><Building2 size={23} aria-hidden="true"/>Your gym, your team</h3><p>Create a gym community or join one to train together.</p></div><button type="button" data-view-section="gyms" onClick={onOpen}>Explore gyms<ArrowRight size={17}/></button></header>
    <div className="sc-examples sc-gym-preview">
      <div className="sc-examples-label"><span>Inside your gym</span><small>For members, staff and gym admins</small></div>
      <div className="sc-examples-grid">{features.map(({Icon,category,detail,title,body,note})=><article className="sc-example-post" key={category}>
        <header className="sc-example-person"><span className="sc-gym-feature-icon"><Icon size={23} aria-hidden="true"/></span><div><strong>{category}</strong><span>{detail}</span></div></header>
        <h4>{title}</h4><p>{body}</p><footer className="sc-example-detail"><ShieldCheck size={15} aria-hidden="true"/>{note}</footer>
      </article>)}</div>
      <p className="sc-examples-caption">Create a gym for up to 100 people, or join an existing community to get started.</p>
    </div>
    <p className="sc-overview-note">Joining a gym does not purchase a membership. Gym staff manage coverage; the admin records payments received.</p>
  </section>
}

export function GymGroups({onBack,initialTab,expectedGymId}:{onBack:()=>void;initialTab?:GymTab;expectedGymId?:string}){
  const owner=usePlanAccount(),confirm=useConfirmation()
  const [createOpen,setCreateOpen]=useState(false)
  const [canCreateGym,setCanCreateGym]=useState(false)
  const [platformOpen,setPlatformOpen]=useState(false)
  const [selectedGym,setSelectedGym]=useState<string>(expectedGymId||'directory')
  const [mine,setMine]=useState<Membership|null>(null),[gyms,setGyms]=useState<Gym[]>([]),[total,setTotal]=useState(0)
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const [search,setSearch]=useState(''),[query,setQuery]=useState(''),[page,setPage]=useState(0),[version,setVersion]=useState(0),[code,setCode]=useState('')
  const [membershipPage,setMembershipPage]=useState(0)
  const memberships=mine?.memberships??[]
  const currentMembershipPage=Math.min(membershipPage,Math.max(0,Math.ceil(memberships.length/membershipPageSize)-1))
  const [name,setName]=useState(''),[description,setDescription]=useState(''),[copied,setCopied]=useState(false)
  const [welcome,setWelcome]=useState(''),[rules,setRules]=useState('')
  const [joinMode,setJoinMode]=useState<'open'|'approval'|'invite'|'closed'>('open')
  const [timeZone,setTimeZone]=useState('Asia/Manila'),[timeZones,setTimeZones]=useState<string[]>(['Asia/Manila','UTC'])
  const [memberSearch,setMemberSearch]=useState(''),[memberRole,setMemberRole]=useState('all'),[memberPage,setMemberPage]=useState(0)
  const visibleMembers=(mine?.members||[]).filter(m=>m.username.toLowerCase().includes(memberSearch.trim().toLowerCase())&&(memberRole==='all'||m.role===memberRole))
  const currentMemberPage=Math.min(memberPage,Math.max(0,Math.ceil(visibleMembers.length/10)-1))
  const generation=useRef(0)
  useEffect(()=>{setSelectedGym(expectedGymId||'directory');setMine(null);setCanCreateGym(false);setCreateOpen(false);setPlatformOpen(false);setMembershipPage(0)},[owner,expectedGymId])
  useEffect(()=>{
    const supported=(Intl as typeof Intl & {supportedValuesOf?:(key:string)=>string[]}).supportedValuesOf?.('timeZone')||['Asia/Manila','UTC','Asia/Tokyo','Europe/London','America/New_York','Australia/Sydney']
    setTimeZones([...new Set([...supported,'Asia/Manila','UTC',timeZone])].sort())
  },[timeZone])
  useEffect(()=>{
    if(!owner){setLoading(false);return}
    const abort=new AbortController(),run=++generation.current
    const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(30000)])
    setLoading(true);setError('')
    ;(async()=>{
      try{
        const membership:Membership=await gymRequest('mine',selectedGym==='directory'?{directory:true}:selectedGym?{gymId:selectedGym}:{},signal)
        if(run!==generation.current)return
        setMine(membership)
        if(membership.gym){setName(membership.gym.name);setDescription(membership.gym.description);setWelcome(membership.gym.welcome_message||'');setRules(membership.gym.rules||'');setJoinMode(membership.gym.join_mode||'open');setTimeZone(membership.gym.time_zone||'Asia/Manila')}
        else{const result=await gymRequest('list',{q:query,page},signal);if(run!==generation.current)return;setGyms(result.gyms);setTotal(result.total);if(page>0&&page*directoryPageSize>=result.total)setPage(Math.max(0,Math.ceil(result.total/directoryPageSize)-1))}
      }catch(e){if(!abort.signal.aborted&&run===generation.current)setError((e as Error).message)}
      finally{if(run===generation.current&&!abort.signal.aborted)setLoading(false)}
    })()
    return()=>{generation.current++;abort.abort()}
  },[owner,query,page,version,selectedGym])
  function openGym(id:string){
    setSelectedGym(id);setMine(current=>current?{...current,gym:null,members:[]}:null)
    setLoading(true);setError('');setNotice('');setCopied(false)
    if(id==='directory'){setName('');setDescription('');setWelcome('');setRules('');setJoinMode('open');setCode('')}
    document.getElementById('gym-workspace-title')?.focus({preventScroll:true})
    document.getElementById('gym-workspace-title')?.scrollIntoView({block:'start',behavior:'instant'})
  }
  async function act(action:string,doc:Record<string,unknown>,success:string):Promise<boolean>{
    if(busy||!owner)return false
    const run=generation.current
    setBusy(true);setError('');setNotice('')
    try{const result:Membership=await gymRequest(action,{...doc,...(!['create','join','cancel_request'].includes(action)&&mine?.gym?{gymId:mine.gym.id}:{})});if(run!==generation.current)return false;setMine(result);if(result.gym)setSelectedGym(result.gym.id);else if(['leave','disband','transfer_leave'].includes(action))setSelectedGym('directory');if(!result.gym){setName('');setDescription('');setWelcome('');setRules('');setCode('')}setNotice(action==='join'&&result.pending?'Join request sent. The gym team will review it.':success);setCopied(false);setVersion(n=>n+1);window.dispatchEvent(new CustomEvent('fitsync-gym-updated',{detail:{owner}}));return true}
    catch(e){if(run===generation.current)setError((e as Error).message);return false}
    finally{setBusy(false)}
  }
  async function confirmAction(title:string,message:string,confirmLabel:string,action:string,doc:Record<string,unknown>,success:string,destructive=false){
    const run=generation.current
    if(await confirm({title,message,confirmLabel,destructive})&&run===generation.current)await act(action,doc,success)
  }
  const gym=mine?.gym,admin=mine?.role==='admin',locked=busy||loading
  const joiningOptions=<div className="gg-field"><label htmlFor="gym-join-mode">Join membership status</label><select id="gym-join-mode" value={joinMode} onChange={event=>setJoinMode(event.target.value as typeof joinMode)}><option value="open">Open — join immediately</option><option value="approval">Approval required — review requests</option><option value="invite">Invite only — join code needed</option>{mine?.role==='admin'&&<option value="closed">Closed to new memberships</option>}</select></div>
  const timeZoneField=<div className="gg-field"><label htmlFor="gym-time-zone">Gym session time zone</label><select id="gym-time-zone" value={timeZone} onChange={event=>setTimeZone(event.target.value)} aria-describedby="gym-time-zone-help">{timeZones.map(zone=><option key={zone} value={zone}>{zone==='Asia/Manila'?'Asia/Manila — Philippine time (UTC+08:00)':zone.replaceAll('_',' ')}</option>)}</select><p id="gym-time-zone-help" className="gg-small">Use the gym’s local time for scheduling and viewing sessions. Existing sessions keep their scheduled moment if this changes.</p></div>
  if(platformOpen)return <GymPlatformManagement key={owner} onBack={()=>{setPlatformOpen(false);setVersion(v=>v+1);requestAnimationFrame(()=>{document.getElementById('gym-workspace-title')?.focus({preventScroll:true});document.getElementById('gym-workspace-title')?.scrollIntoView({block:'start',behavior:'instant'})})}}/>
  return <section className={`sc-gyms ${!gym ? 'gg-selection-editorial' : ''}`} aria-labelledby="gym-workspace-title">
    <button className="gg-back" type="button" disabled={busy} onClick={()=>{if(selectedGym!=='directory')openGym('directory');else onBack()}}><ArrowLeft size={17}/>{selectedGym!=='directory'?'Back to gyms':'Back to community'}</button>
    <header className="gg-heading"><div><h2 id="gym-workspace-title" tabIndex={-1}>{gym?gym.name:selectedGym==='directory'?'Your gyms':'Loading your gym'}</h2><p>{gym?`${admin?'Gym admin':mine?.role==='staff'?'Staff':'Gym member'} | ${mine?.members.length||0}/100 members | ${gym.time_zone||'Asia/Manila'}`:'Open one of your gyms, join another community or create your own.'}</p></div>{owner&&!admin&&<button type="button" disabled={locked} onClick={()=>setVersion(n=>n+1)} aria-label="Refresh gyms" title="Refresh gyms"><RefreshCw size={17}/></button>}</header>
    {!owner?<p className="gg-feedback">Sign in to create or join a gym. Local tester previews cannot create real memberships.</p>:<>
      {error&&<div className="gg-feedback gg-error" role="alert">{error}<button type="button" disabled={busy} onClick={()=>setVersion(n=>n+1)}>Try again</button></div>}
      {notice&&<p className="gg-feedback gg-success" role="status">{notice}</p>}
      {loading&&<p className="gg-feedback" role="status">Loading gym information…</p>}
      {!loading&&expectedGymId&&selectedGym===expectedGymId&&expectedGymId!==gym?.id&&<p className="gg-feedback">This notification is for a gym you no longer belong to, or a join request that has ended. Your current gym information is shown below.</p>}
      {gym?<GymRequestContext.Provider value={gym.id}>

        <GymCommunityTools key={gym.id} membership={mine} owner={owner} locked={locked} onAction={act} actionError={error} settings={admin?<GymAdminSettings membership={mine} locked={locked} onAction={act}/>:<section className="gg-settings-content"><h3>{admin?'Gym settings':'Gym information & rules'}</h3><p className="gg-small">{admin?'Manage the welcome message, rules, joining policy and local time.':'Read the welcome message, rules and joining information for your gym.'}</p>
          <div className="gg-code"><div><span>Join code</span><strong>{gym.join_code}</strong></div><button type="button" disabled={locked} onClick={async()=>{try{await navigator.clipboard.writeText(gym.join_code||'');setCopied(true)}catch{setError('Copy is unavailable. Select the join code and copy it manually.')}}}>{copied?<Check size={16}/>:<Copy size={16}/>}<span>{copied?'Copied':'Copy code'}</span></button></div>
          <p className="gg-small">{gym.join_mode==='closed'?'Closed to new memberships.':gym.join_mode==='approval'?'Approval required. Staff or admin review every request, including requests made with a code.':gym.join_mode==='invite'?'Invite only. This gym is hidden from search; anyone with its code can join unless banned.':'Open gym. Anyone signed in can join unless banned.'} Staff is a community role, not a professional qualification.</p>
        <GymGuidance membership={mine}/>
        <details className="gg-admin-details"><summary>{admin?'Ownership & gym deletion':'Leave this gym'}</summary>        <div className="gg-exit">{admin?<><p>You can transfer ownership from Manage members before leaving. Deleting the gym removes its shared content, income records and all memberships.</p><button type="button" className="gg-danger" disabled={locked} onClick={()=>void confirmAction('Delete this gym?',`Delete ${gym.name}, its shared content, all income records and all ${mine.members.length} memberships? Personal FitSync accounts and records stay intact.`,'Delete gym','disband',{},'Gym deleted.',true)}><Trash2 size={16}/>Delete gym</button></>:<button type="button" disabled={locked} onClick={()=>void confirmAction('Leave this gym?',`Leave ${gym.name}? Your personal FitSync plans and records stay intact.`,'Leave gym','leave',{},'You left the gym.')}><LogOut size={16}/>Leave gym</button>}</div></details>
        </section>} initialTab={!expectedGymId||expectedGymId===gym.id?initialTab:undefined}>
        <section className="gg-roster" aria-labelledby="gym-roster-title"><header><h3 id="gym-roster-title">Members</h3><p>{admin?'Assign staff, manage members or transfer ownership.':'Staff review requests, manage announcements and organize sessions. Only the admin manages roles.'}</p></header><div className="gg-roster-filters"><div className="gg-field"><label htmlFor="gym-member-search">Search members</label><input id="gym-member-search" type="search" maxLength={100} value={memberSearch} onChange={e=>{setMemberSearch(e.target.value);setMemberPage(0)}}/></div><div className="gg-field"><label htmlFor="gym-member-role">Role</label><select id="gym-member-role" value={memberRole} onChange={e=>{setMemberRole(e.target.value);setMemberPage(0)}}><option value="all">All roles</option><option value="admin">Gym admin</option><option value="staff">Staff</option><option value="member">Gym member</option></select></div></div><p className="gg-meta">{visibleMembers.length} matching {visibleMembers.length===1?'member':'members'}</p>{!visibleMembers.length&&<p className="gg-empty">No members match these filters.</p>}<ul>{visibleMembers.slice(currentMemberPage*10,currentMemberPage*10+10).map(member=><li key={member.user_id}><span className="gg-member-avatar" aria-hidden="true">{member.username.slice(0,2).toUpperCase()}</span><div className="gg-member-name"><strong>{member.username}{member.user_id===owner?' (you)':''}</strong><span className="gg-member-role">{member.role==='admin'?<><Crown size={13}/>Gym admin</>:member.role==='staff'?'Staff':'Gym member'}</span></div>{admin&&member.role!=='admin'&&<div className="gg-member-actions"><button type="button" disabled={locked} onClick={()=>void confirmAction(member.role==='staff'?'Change to gym member?':'Promote to staff?',`${member.username} will become ${member.role==='staff'?'a gym member':'staff'}. Staff can review requests, manage announcements and sessions, and moderate discussion.`,member.role==='staff'?'Make member':'Make staff','role',{userId:member.user_id,role:member.role==='staff'?'member':'staff'},'Member role updated.')}>{member.role==='staff'?'Make member':'Make staff'}</button><details className="gg-member-more"><summary>More actions</summary><button type="button" disabled={locked} onClick={()=>void confirmAction('Transfer gym ownership?',`${member.username} will become the only gym admin. You will become staff and lose admin controls.`,'Transfer ownership','transfer',{userId:member.user_id},'Gym ownership transferred.')}>Make admin</button><button type="button" className="gg-danger" disabled={locked} onClick={()=>void confirmAction('Remove member?',`Remove ${member.username}? They can request or join again under the gym’s joining policy.`,'Remove member','remove',{userId:member.user_id},'Member removed.',true)}>Remove</button><button type="button" className="gg-danger" disabled={locked} onClick={()=>void confirmAction('Ban member?',`Remove ${member.username} and block them from rejoining, including by code? Only the admin can lift this ban.`,'Ban member','ban',{userId:member.user_id},'Member banned.',true)}>Ban</button></details></div>}</li>)}</ul><HistoryPagination page={currentMemberPage} total={visibleMembers.length} pageSize={10} previousLabel="Previous" nextLabel="Next" onChange={setMemberPage} label="Gym member pages"/></section>
        </GymCommunityTools>
      </GymRequestContext.Provider>:mine&&(!loading||selectedGym==='directory')?<>
        <section className="gg-my-gyms gg-selection-section gg-select-own" aria-labelledby="your-gyms-title">
          <header className="gg-selection-heading">
            <span className="gg-selection-icon"><Building2 size={22} aria-hidden="true"/></span>
            <div><h3 id="your-gyms-title">Your gym memberships</h3><p>Open a gym to see your plan, attendance and team.</p></div>
            <span className="gg-selection-count" aria-label={memberships.length + ' memberships'}>{memberships.length}</span>
          </header>
          <div className="gg-memberships-layout">
            <div className="gg-memberships-content">
              {memberships.length ? <div className="gg-my-gyms-list">
                {memberships.slice(currentMembershipPage * membershipPageSize, (currentMembershipPage + 1) * membershipPageSize).map(item =>
                  <button type="button" key={item.id} disabled={locked} onClick={()=>openGym(item.id)}>
                    <span className="gg-my-gym-icon"><Building2 size={22} aria-hidden="true"/></span>
                    <span><strong>{item.name}</strong><small className={'gg-membership-role gg-role-' + item.role}>{item.role==='admin'?'Gym admin':item.role==='staff'?'Staff':'Gym member'}</small></span>
                    <ArrowRight size={18} aria-hidden="true"/>
                  </button>
                )}
              </div> : <p className="gg-selection-empty">Your joined and created gyms will appear here. Join or create a gym below to get started.</p>}
              <HistoryPagination page={currentMembershipPage} total={memberships.length} pageSize={membershipPageSize} disabled={locked} label="Gym membership pages" previousLabel="Previous" nextLabel="Next" onChange={setMembershipPage}/>
            </div>
            <figure className="gg-memberships-photo"><img src="/article-photos/strength.webp" alt="" width={800} height={500}/><figcaption>Find your rhythm.<br/>Bring your people.</figcaption></figure>
          </div>
        </section>
        {(mine.pendingRequests||[]).map(request=><div key={request.gym_id} className="gg-feedback gg-pending" role="status"><div><strong>Waiting for {request.name}</strong><p>The gym team is reviewing your join request.</p></div><button type="button" disabled={locked} onClick={()=>void act('cancel_request',{gymId:request.gym_id},'Join request cancelled.')}>Cancel request</button></div>)}
        <GymOwnerAccess key={owner} onPermission={setCanCreateGym} onOpenManagement={()=>setPlatformOpen(true)}/>
        <section className="gg-selection-section gg-select-access" aria-labelledby="gym-access-title"><header className="gg-selection-heading"><span className="gg-selection-icon"><Plus size={22} aria-hidden="true"/></span><div><h3 id="gym-access-title">Join or create a gym</h3><p>Enter a code from your gym, or start your own community.</p></div></header>
        <div className="gg-entry"><form onSubmit={event=>{event.preventDefault();void act('join',{code:code.trim()},'You joined the gym.')}}><h4>Have a join code?</h4><p className="gg-entry-note">Use the 10-character code shared by your gym.</p><fieldset disabled={locked}><label htmlFor="gym-join-code">Gym code<input id="gym-join-code" required minLength={10} maxLength={10} autoCapitalize="characters" spellCheck={false} value={code} onChange={event=>setCode(event.target.value.toUpperCase())} placeholder="10-character code"/></label><button className="gg-primary" type="submit">Join gym</button></fieldset></form>
          <div className="gg-create-launch"><div className="gg-create-launch-heading"><Users size={26} aria-hidden="true"/><h4>Create a gym</h4></div><p>Verified owners can create a gym and manage its members, plans and attendance.</p><button type="button" className="gg-primary" disabled={locked||!canCreateGym} onClick={()=>setCreateOpen(true)}><Plus size={16} aria-hidden="true"/>Create gym</button></div></div></section>
        {createOpen&&canCreateGym&&<AdminModal title="Create a gym" busy={busy} onClose={()=>setCreateOpen(false)}>{error&&<p className="gg-feedback gg-error" role="alert">{error}</p>}<div className="gg-create-modal"><form onSubmit={async event=>{event.preventDefault();if(await act('create',{name,description,joinMode,timeZone},'Your gym is ready. You are the gym admin.'))setCreateOpen(false)}}><fieldset disabled={locked}><label>Gym name<input required minLength={3} maxLength={60} value={name} onChange={event=>setName(event.target.value)} placeholder="Your team’s name"/></label><label>Description<textarea maxLength={400} value={description} onChange={event=>setDescription(event.target.value)} placeholder="Tell members what your gym is about"/></label>{joiningOptions}{timeZoneField}<p className="gg-small">Each gym supports up to 100 members. You become its admin. Your other gyms and pending requests stay unchanged.</p><button className="gg-primary" type="submit">Create gym</button></fieldset></form></div></AdminModal>}
        <section className="gg-selection-section gg-select-discover" aria-labelledby="gym-discover-title"><header className="gg-selection-heading"><span className="gg-selection-icon"><Search size={22} aria-hidden="true"/></span><div><h3 id="gym-discover-title">Explore gym communities</h3><p>Browse gyms and check their joining policy.</p></div></header>
        <form className="gg-search" onSubmit={event=>{event.preventDefault();setQuery(search.trim());setPage(0)}}><label htmlFor="gym-search">Find a gym by name</label><div><input id="gym-search" type="search" maxLength={100} value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search gym communities"/><button type="submit" disabled={locked}><Search size={17}/>Search</button></div></form>
        <p className="gg-small" role="status">{total?`${total} gym ${total===1?'community':'communities'}`:'No gyms found. Create the first one or try a different name.'}</p>
        <div className="gg-directory">{gyms.map(item=><article key={item.id}><header className="gg-directory-title"><span><Building2 size={23} aria-hidden="true"/></span><h4>{item.name}</h4></header><p>{item.description||'A FitSync gym community. Join to meet the team.'}</p><span className={`gg-joining-badge gg-joining-${item.join_mode||'open'}`}>{item.join_mode==='closed'?'Closed to new memberships':item.join_mode==='approval'?'Approval required':'Open joining'}</span><footer><span>{item.member_count}/100 members</span><button type="button" className="gg-primary" disabled={locked||(!mine.memberships?.some(member=>member.id===item.id)&&(item.join_mode==='closed'||(item.member_count||0)>=100||!!mine.pendingRequests?.some(request=>request.gym_id===item.id)))} onClick={()=>{if(mine.memberships?.some(member=>member.id===item.id)){openGym(item.id)}else void act('join',{gymId:item.id},'You joined the gym.')}}>{mine.memberships?.some(member=>member.id===item.id)?'Open gym':item.join_mode==='closed'?'Closed':(item.member_count||0)>=100?'Full':mine.pendingRequests?.some(request=>request.gym_id===item.id)?'Requested':item.join_mode==='approval'?'Request to join':'Join gym'}</button></footer></article>)}</div>
        <HistoryPagination page={page} total={total} pageSize={directoryPageSize} disabled={locked} label="Gym community pages" previousLabel="Previous" nextLabel="Next" onChange={setPage}/>
        </section>
      </>:null}
    </>}
    <p className="gg-small gg-disclaimer">Gym groups are user-created communities. New gym creation requires an ownership review. Approval does not certify trainers or professional qualifications. Membership does not share private progress photos, nutrition logs, email addresses or payment details.</p>
  </section>
}
