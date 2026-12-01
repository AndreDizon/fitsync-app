'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, Check, Flame, Heart, Zap, Leaf, LockKeyhole, RefreshCw, Sparkles, Waves } from 'lucide-react'
import { usePlanAccount } from '@/lib/playlist-account'
import { accountRequest } from '@/lib/account-request'
import { syncProgressVisits } from '@/lib/progress'
import { celebrateSyncFox } from '@/lib/sync-fox'
import { dateInZone } from '../../shared/progress'
import { canHatchPet, isPetLobby, petCatalog, petIds, petImage, petStage, type PetId, type PetLobby } from '../../shared/streak-pets'
import '@/app/streak-pet.css'

const icons = { fire: Flame, nature: Leaf, water: Waves }

// Canvas width/height and visible pixel bounds. Each GIF uses the union of all frames.
const petArtBounds = {
 fire: {
  animated: [[887,443,213,8,709,416], [656,599,45,30,601,535], [656,599,27,15,651,535], [887,443,177,9,713,417]],
  still: [[520,260,140,7,379,244], [520,475,69,27,459,422], [520,475,80,14,471,424], [520,260,126,5,418,245]],
 },
 nature: {
  animated: [[627,627,55,66,587,545], [627,627,14,60,596,554], [627,627,12,38,583,580], [627,627,24,7,609,584]],
  still: [[520,520,94,64,449,452], [520,520,34,49,479,459], [520,520,31,39,438,481], [520,520,31,5,458,485]],
 },
 water: {
  animated: [[627,627,71,27,590,566], [627,627,54,9,595,583], [627,627,10,34,589,585], [627,627,0,17,611,588]],
  still: [[520,520,66,26,471,469], [520,520,63,23,486,478], [520,520,15,28,473,477], [520,520,19,28,462,488]],
 },
} as const

function PetArt({ id, level, still = false, alt, lazy = false }: {
 id: PetId
 level: number
 still?: boolean
 alt: string
 lazy?: boolean
}) {
 const [width, height, left, top, right, bottom] = petArtBounds[id][still ? 'still' : 'animated'][petStage(level) - 1]
 const artWidth = right - left + 1
 const artHeight = bottom - top + 1
 return <div className="pet-art-frame">
  <div className="pet-art-bounds" style={{ '--pet-art-ratio': artWidth / artHeight } as CSSProperties}>
   <img
    src={petImage(id, level, still)}
    alt={alt}
    loading={lazy ? 'lazy' : undefined}
    width={width}
    height={height}
    style={{ width: `${width / artWidth * 100}%`, height: `${height / artHeight * 100}%`, left: `${-left / artWidth * 100}%`, top: `${-top / artHeight * 100}%` }}
   />
  </div>
 </div>
}

const habitats = {
 fire: { name: 'Sunstone Hollow', lore: 'Born from a sun-warmed ember, this little guardian lights the paths of Sunstone Hollow. Every small effort helps its spark grow brighter.', trait: 'Brave at heart', base: [24, 18, 28] },
 nature: { name: 'Dewdrop Glade', lore: 'A quiet guardian of Dewdrop Glade, this companion carries the promise of a new leaf. With patient care, its tiny sprouts become a sheltering forest.', trait: 'Steady by nature', base: [28, 24, 18] },
 water: { name: 'Moonpool Cove', lore: 'Hatched beside the clear pools of Moonpool Cove, this curious friend follows even the smallest ripple. Each day together gives its gentle tide more strength.', trait: 'Always finding a way', base: [18, 28, 24] },
} as const

const evolutionLevels = [1, 15, 30, 60]

export function StreakPetLobby({ onBack, localTester = false }: { onBack: () => void; localTester?: boolean }) {
 const owner = usePlanAccount()
 const preferenceKey = 'fitsync-pet-evolution:' + (localTester ? 'local-tester' : owner)
 const [forms, setForms] = useState<Partial<Record<PetId, number>>>({})
 const [lobby, setLobby] = useState<PetLobby | null>(null)
 const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false)
 const [error, setError] = useState(''), [hatching, setHatching] = useState<PetId | null>(null)
 const [revealed, setRevealed] = useState(false), [reduced, setReduced] = useState(false)
 const [notice, setNotice] = useState('')
 const alive = useRef(true), hatchTitle = useRef<HTMLHeadingElement>(null)
 const requestId = useRef(0), accountGeneration = useRef(0), mutation = useRef(false)
 const dialog = useRef<HTMLDialogElement>(null)
 async function request(action?: 'hatch' | 'select', pet?: PetId) {
  if (localTester) {
   const today = dateInZone()
   const petProgress = { level: 100, points: 990, hatchedOn: today }
   let active: PetId = pet ?? 'fire'
   try {
    const stored = localStorage.getItem('fitsync-tester-active-pet')
    if (pet) localStorage.setItem('fitsync-tester-active-pet', pet)
    else if (petIds.includes(stored as PetId)) active = stored as PetId
   } catch {}
   return { active, pets: { fire: petProgress, nature: petProgress, water: petProgress }, today, creditedThrough: null } satisfies PetLobby
  }
  const data = await accountRequest('/api/streak-pet', { method: action ? 'POST' : 'GET', cache: 'no-store', headers: action ? { 'Content-Type': 'application/json' } : undefined, body: action ? JSON.stringify({ action, pet }) : undefined, signal: AbortSignal.timeout(30000) }, 'Streak pet')
  if (data.userId !== owner) throw new Error('Your account changed. Reload before continuing.')
  if (!isPetLobby(data.lobby)) throw new Error('Pet progress could not be read. Refresh to retry safely.')
  return data.lobby
 }
 async function refresh() {
  if (mutation.current) return
  const id = ++requestId.current
  setLoading(true); setError('')
  try {
   if (!owner && !localTester) throw new Error('Sign in to hatch a pet and save its progress.')
   if (owner && !localTester) await syncProgressVisits(owner).catch(() => {})
   const next = await request()
   if (alive.current && requestId.current === id) setLobby(next)
  } catch (err) { if (alive.current && requestId.current === id) setError((err as Error).message) }
  finally { if (alive.current && requestId.current === id) setLoading(false) }
 }
 useEffect(() => {
  alive.current = true; accountGeneration.current++; mutation.current = false; setBusy(false); setHatching(null); setLobby(null); void refresh()
  const saved: Partial<Record<PetId, number>> = {}
  try {
   for (const id of petIds) {
    const level = Number(localStorage.getItem(preferenceKey + ':' + id))
    if (evolutionLevels.includes(level)) saved[id] = level
   }
  } catch {}
  setForms(saved)
  const media = matchMedia('(prefers-reduced-motion: reduce)')
  const motion = () => setReduced(media.matches)
  motion(); media.addEventListener('change', motion)
  const visible = () => { if (document.visibilityState === 'visible') void refresh() }
  document.addEventListener('visibilitychange', visible)
  const timer = setInterval(visible, 60000)
  return () => { alive.current = false; requestId.current++; clearInterval(timer); document.removeEventListener('visibilitychange', visible); media.removeEventListener('change', motion) }
  // Each account gets a fresh server-owned lobby; no shared device progress.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [owner, localTester, preferenceKey])
 useEffect(() => {
  if (!hatching) return
  const previous = document.activeElement as HTMLElement | null
  dialog.current?.showModal(); hatchTitle.current?.focus()
  const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden'
  const timer = setTimeout(() => { setRevealed(true); celebrateSyncFox() }, reduced ? 0 : 1500)
  return () => { clearTimeout(timer); dialog.current?.close(); document.body.style.overflow = overflow; previous?.focus() }
 }, [hatching, reduced])
 async function choose(id: PetId) {
  if (busy || loading) return
  const generation = accountGeneration.current; mutation.current = true; requestId.current++
  setBusy(true); setError(''); setNotice('')
  const hatch = !lobby?.pets[id]
  try {
   const next = await request(hatch ? 'hatch' : 'select', id)
   if (!alive.current || generation !== accountGeneration.current) return
   setLobby(next)
   if (hatch) { setRevealed(false); setHatching(id) }
   else setNotice(petCatalog[id].name + ' is now your growing companion.')
  } catch (err) { if (alive.current && generation === accountGeneration.current) setError((err as Error).message) }
  finally { if (alive.current && generation === accountGeneration.current) { mutation.current = false; setBusy(false); setLoading(false) } }
 }
 const active = lobby?.active, progress = active ? lobby?.pets[active] : null
 const unlocked = lobby ? canHatchPet(lobby) : false
 const preferredLevel = active ? forms[active] : undefined
 const displayLevel = progress && preferredLevel && preferredLevel <= progress.level ? preferredLevel : progress?.level ?? 1
 const stage = petStage(displayLevel)
 const nextLevel = progress ? evolutionLevels[petStage(progress.level)] : undefined
 const milestone = progress && progress.level < 100 ? (nextLevel || 100) : null
 const habitat = active ? habitats[active] : null
 function chooseEvolution(level: number) {
  if (!active || !progress || level > progress.level || !evolutionLevels.includes(level)) return
  setForms(current => ({ ...current, [active]: level }))
  try { localStorage.setItem(preferenceKey + ':' + active, String(level)) } catch {}
  setNotice(petCatalog[active].stages[petStage(level) - 1] + ' is now displayed in your companion habitat.')
 }
 return <div className="page streak-pet-page">
  <button className="pet-back" onClick={onBack}><ArrowLeft size={18}/>Back</button>
  <header className="pet-page-heading"><div><h1>Your streak companions</h1><p>Hatch a little friend. Grow together through daily visits, completed tasks and water logs.</p></div><button className="pet-refresh" onClick={() => void refresh()} disabled={loading || busy} aria-label="Refresh pet progress"><RefreshCw size={19}/></button></header>
  {error && <div role="alert" className="pet-error"><p>{error}</p><button onClick={() => void refresh()} disabled={loading}>Try again</button></div>}
  {notice && <p role="status" className="pet-notice">{notice}</p>}
  {loading && !lobby && <p role="status" className="pet-loading">Getting your companions ready…</p>}
  {active && progress && <section className="pet-habitat" data-element={active} aria-label="Your active companion">
   <div className="pet-habitat-art" style={{ backgroundImage: 'url(/mascot/pets/habitat-' + active + '.webp)' }}><span className="pet-habitat-place">{habitat?.name}</span><PetArt id={active} level={displayLevel} still={reduced} alt={petCatalog[active].stages[stage - 1] + ', evolution stage ' + stage}/><span className="pet-level">Level {progress.level}</span></div>
   <div className="pet-habitat-copy"><div className="pet-companion-heading"><h2>{petCatalog[active].stages[stage - 1]}</h2><span className="pet-element">{petCatalog[active].element} · Stage {stage} of 4</span></div><p className="pet-lore">{habitat?.lore}</p>
    <div className="pet-trait"><Sparkles size={15} aria-hidden="true"/>{habitat?.trait}</div>
    <dl className="pet-stats" aria-label="Companion stats">{[{ name: 'Health', Icon: Heart }, { name: 'Stamina', Icon: Zap }, { name: 'Spirit', Icon: Sparkles }].map(({ name, Icon }, index) => <div key={name}><dt><Icon size={16} aria-hidden="true"/>{name}</dt><dd>{(habitat?.base[index] || 0) + (progress.level - 1) * 2}</dd></div>)}</dl>
    <p className="pet-stat-note">Pet attributes grow by 2 each level. These are playful stats, not your health measurements.</p>
    {milestone && <><label htmlFor="pet-growth">{milestone === 100 ? 'Next egg unlock' : 'Next evolution'}<strong>Level {milestone}</strong></label><progress id="pet-growth" value={progress.level} max={milestone}/><small>{((progress.points || 0) / 10).toFixed(1)} points earned / {Math.max(0, (milestone - 1) - (progress.points || 0) / 10).toFixed(1)} points to go</small></>}
    <p className="pet-keep">{progress.level >= 100 ? (Object.keys(lobby?.pets || {}).length < 3 ? 'Level 100 reached! Check your nursery for your next companion.' : 'All three companions are hatched. Keep growing together beyond level 100!') : '+0.5 points per daily visit · +0.2 per completed task or water log. Every point adds a level.'} Earned levels stay when your streak breaks.</p>
   </div>
  </section>}
  <section className="pet-nursery" aria-labelledby="pet-eggs-title"><div className="pet-section-title"><div><h2 id="pet-eggs-title">{active ? 'Your nursery' : 'Choose your first companion'}</h2><p>{active ? Object.keys(lobby?.pets || {}).length === 3 ? 'Your three companions are here. Choose who earns your next points.' : unlocked ? 'Your next egg is ready. Choose who joins you next.' : 'Grow every hatched companion to level 100 to unlock another egg.' : 'Three eggs. One first friend. Pick the element you like.'}</p></div><span>{Object.keys(lobby?.pets || {}).length} / 3 hatched</span></div>
   <div className="pet-starters">{petIds.map(id => {
    const data = lobby?.pets[id], locked = !data && !unlocked, Icon = icons[id], selected = active === id
    return <article className="pet-starter" key={id} data-element={id} data-selected={selected}>
     <div className="pet-starter-visual">{data ? <PetArt id={id} level={data.level} still alt={petCatalog[id].stages[petStage(data.level) - 1]} lazy/> : <Egg id={id}/>}<span className="pet-starter-state">{data ? 'Level ' + data.level : locked ? <><LockKeyhole size={13}/>Locked egg</> : 'Ready to hatch'}</span></div>
     <div className="pet-starter-copy"><span className="pet-element"><Icon size={15}/>{petCatalog[id].element}</span><h3>{petCatalog[id].name}</h3><p>{petCatalog[id].description}</p><button disabled={!lobby || busy || loading || locked || selected} onClick={() => void choose(id)}>{selected ? <><Check size={16}/>Growing with you</> : data ? 'Switch to ' + petCatalog[id].name : locked ? 'Unlock at level 100' : <><Sparkles size={16}/>Hatch this egg</>}</button></div>
    </article>
   })}</div>
  </section>
  <section className="pet-evolutions" data-element={active || 'fire'} aria-labelledby="pet-evolution-title"><h2 id="pet-evolution-title">Your evolution preview</h2><p>{active ? 'Choose an unlocked form to display in your companion habitat.' : 'Hatch your first companion to preview its four forms.'} Levels keep going after 100.</p>
   {active && progress && <ol className="pet-evolution-previews">{evolutionLevels.map((level, index) => {
    const locked = progress.level < level, current = stage === index + 1
    return <li key={level} data-locked={locked} data-current={current} aria-current={current ? 'step' : undefined}>
     <div className="pet-evolution-art"><PetArt id={active} level={level} still alt={locked ? 'Locked evolution silhouette' : petCatalog[active].stages[index]} lazy/>{locked && <LockKeyhole className="pet-evolution-lock" size={18} aria-hidden="true"/>}</div>
     <div className="pet-evolution-caption"><strong>{['Levels 1–14', 'Levels 15–29', 'Levels 30–59', 'Level 60+'][index]}</strong><span>{locked ? 'Mystery form' : petCatalog[active].stages[index]}</span>{locked ? <small>Unlocks at level {level}</small> : <button type="button" aria-pressed={current} aria-label={'Display ' + petCatalog[active].stages[index]} onClick={() => chooseEvolution(level)}>{current ? 'Displayed form' : 'Use this form'}</button>}</div>
    </li>
   })}</ol>}
  </section>
  {hatching && <dialog ref={dialog} className="pet-hatch-overlay" aria-modal="true" onCancel={event => { if (!revealed) event.preventDefault(); else setHatching(null) }} aria-labelledby="pet-hatch-title" onKeyDown={event => { if (event.key === 'Escape' && revealed) setHatching(null); if (event.key === 'Tab') { event.preventDefault(); if (revealed) event.currentTarget.querySelector<HTMLButtonElement>('button')?.focus() } }}><section className="pet-hatch-scene" data-element={hatching} data-revealed={revealed}>
   <h2 ref={hatchTitle} tabIndex={-1} id="pet-hatch-title">{revealed ? 'Meet ' + petCatalog[hatching].name + '!' : 'A little magic is happening…'}</h2>
   <div className="pet-hatch-art">{Array.from({ length: 12 }, (_, i) => <Sparkles key={i} aria-hidden="true" className="pet-spark" style={{ '--spark': i } as CSSProperties}/>)}{revealed ? <PetArt id={hatching} level={1} still alt={petCatalog[hatching].name + ' has hatched'}/> : <Egg id={hatching}/>}</div>
   <p role="status">{revealed ? 'Level 1 · Your adventure together starts today.' : 'Your companion is safely saved.'}</p>
   {revealed && <button autoFocus onClick={() => { setHatching(null); setNotice(petCatalog[hatching].name + ' hatched at level 1!') }}>Let’s grow together</button>}
  </section></dialog>}
 </div>
}
function Egg({ id }: { id: PetId }) {
 const Icon = icons[id]
 return <div className="pet-egg" aria-label={petCatalog[id].element + ' egg'} role="img"><span className="pet-egg-shell"><Icon size={42} strokeWidth={1.5}/></span><span className="pet-egg-shadow"/></div>
}
