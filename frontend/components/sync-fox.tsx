'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight, Flame, Power, Settings, SlidersHorizontal, Sparkles, X } from 'lucide-react'
import { openCoachChatEvent, syncFoxCelebrateEvent, useSyncFoxPreference } from '@/lib/sync-fox'
import '@/app/sync-fox.css'

type Point = { x: number; y: number }
const foxSize = () => Math.round(Math.max(80, Math.min(160, window.innerWidth * .1)))
const randomIdle = () => Math.random() < .5 ? 'idle' : 'idle-wave'
const idleDelay = 10_000
const idleMessageDuration = 6_000
const idleMessages = [
  'Hey, feeling stuck? Tap me for a little help.',
  'Need a quick win? Pick one thing from your plan.',
  'Water break? A few sips go a long way.',
  'What’s your next move? I can help you find one.',
]
const tourTopics = {
  home: { title: 'Home', message: 'Hi, I’m Sync! Home shows today’s tasks, your water log, and how your streak is going.' },
  plans: { title: 'Plans', message: 'Here’s your schedule. Pick a day, see your workouts and meals, and mark things done as you go.' },
  social: { title: 'Social', message: 'Share a small win in the forum, meet a workout buddy, or join your gym’s community.' },
  progress: { title: 'Progress', message: 'See which habits are sticking, save a check-in, and claim the milestones you’ve earned.' },
}
type TourPage = keyof typeof tourTopics
const clamp = (point: Point) => {
  const verticalClearance = Math.min(92, Math.max(8, (window.innerHeight - foxSize()) / 2))
  return { x: Math.max(8, Math.min(window.innerWidth - foxSize() - 8, point.x)),
    y: Math.max(verticalClearance, Math.min(window.innerHeight - foxSize() - verticalClearance, point.y)) }
}

export function SyncFox({ name, onSettings, onOnboarding, onStreakPet, suppressed = false, tourKey, activePage }: {
  name: string; onSettings: () => void; onOnboarding: () => void; onStreakPet?: () => void; suppressed?: boolean;
  tourKey?: string; activePage?: string
}) {
  const [enabled, setEnabled] = useSyncFoxPreference()
  const [point, setPoint] = useState<Point | null>(null)
  const [open, setOpen] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [idleMessage, setIdleMessage] = useState('')
  const [state, setState] = useState('idle'), [reduced, setReduced] = useState(false), [modal, setModal] = useState(false)
  const root = useRef<HTMLDivElement>(null), launcher = useRef<HTMLButtonElement>(null), closeButton = useRef<HTMLButtonElement>(null)
  const drag = useRef<{ id: number; origin: Point; start: Point; moved: boolean } | null>(null)
  const didDrag = useRef(false), celebrating = useRef(false)
  const queuedCelebration = useRef(false)
  const dockRight = useRef(true), snapAnimation = useRef<Animation | null>(null)
  const bubble = useRef<HTMLElement>(null)
  const [bubbleHeight, setBubbleHeight] = useState(440)
  const canSpeak = enabled && !suppressed && !modal && !open && !dragging
  const tourPage = activePage && Object.hasOwn(tourTopics, activePage) ? activePage as TourPage : undefined
  const { tip, skipTour } = useFoxTour(tourKey, tourPage, canSpeak)
  const canShowIdleMessage = canSpeak && !tip

  useLayoutEffect(() => {
    if (!open || !bubble.current) return
    const measure = () => setBubbleHeight(bubble.current?.getBoundingClientRect().height ?? 440)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(bubble.current)
    return () => observer.disconnect()
  }, [open, enabled, suppressed, modal])

  function dock(released: Point) {
    const bounded = clamp(released)
    dockRight.current = bounded.x + foxSize() / 2 >= window.innerWidth / 2
    const destination = { ...bounded, x: dockRight.current ? window.innerWidth - foxSize() - 8 : 8 }
    snapAnimation.current?.cancel()
    setPoint(destination)
    if (!reduced && launcher.current && bounded.x !== destination.x) {
      snapAnimation.current = launcher.current.animate([
        { transform: 'translateX(' + (bounded.x - destination.x) + 'px)' },
        { transform: 'translateX(0)' }
      ], { duration: 320, easing: 'cubic-bezier(.22, 1, .36, 1)' })
    }
  }

  useEffect(() => {
    const size = foxSize()
    setPoint(clamp({ x: window.innerWidth - size - 8, y: window.innerHeight - size - 110 }))
    const resize = () => {
      snapAnimation.current?.cancel()
      drag.current = null
      setDragging(false)
      setPoint(previous => previous && clamp({ ...previous, x: dockRight.current ? window.innerWidth - foxSize() - 8 : 8 }))
    }
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const motion = () => setReduced(media.matches)
    motion(); media.addEventListener('change', motion); window.addEventListener('resize', resize)
    const dialogs = () => setModal(!!document.querySelector('dialog[open], [aria-modal="true"]'))
    const observer = new MutationObserver(dialogs)
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'aria-modal'] })
    dialogs()
    for (const name of ['idle', 'idle-wave', 'running', 'celebrate', 'dragging']) { const preload = new Image(); preload.src = '/mascot/sync/' + name + '.webp' }
    return () => { snapAnimation.current?.cancel(); observer.disconnect(); window.removeEventListener('resize', resize); media.removeEventListener('change', motion) }
  }, [])

  useEffect(() => {
    if (!enabled) return
    setState(randomIdle())
    let scrollTimer: ReturnType<typeof setTimeout>, celebrationTimer: ReturnType<typeof setTimeout>
    const scroll = () => {
      if (open || celebrating.current || drag.current) return
      setState('running'); clearTimeout(scrollTimer)
      scrollTimer = setTimeout(() => setState(randomIdle()), 700)
    }
    const celebrate = () => {
      celebrating.current = true; clearTimeout(scrollTimer); clearTimeout(celebrationTimer); setState('celebrate')
      celebrationTimer = setTimeout(() => { celebrating.current = false; setState(randomIdle()) }, 3600)
    }
    const idleTimer = setInterval(() => {
      if (!open && !celebrating.current && !drag.current) setState(current => current === 'running' ? current : randomIdle())
    }, 12000)
    window.addEventListener('scroll', scroll, { passive: true }); window.addEventListener(syncFoxCelebrateEvent, celebrate)
    return () => { clearTimeout(scrollTimer); clearTimeout(celebrationTimer); clearInterval(idleTimer); celebrating.current = false; window.removeEventListener('scroll', scroll); window.removeEventListener(syncFoxCelebrateEvent, celebrate) }
  }, [enabled, open])

  useEffect(() => {
    if (suppressed || modal || !enabled) { setOpen(false); drag.current = null; setDragging(false) }
    if ((suppressed || modal) && celebrating.current) queuedCelebration.current = true
    if (!suppressed && !modal && enabled && queuedCelebration.current) {
      queuedCelebration.current = false
      window.dispatchEvent(new Event(syncFoxCelebrateEvent))
    }
  }, [suppressed, modal, enabled])

  useEffect(() => {
    setIdleMessage('')
    if (!canShowIdleMessage) return
    let lastActivity = 0
    let idleTimer: number | undefined
    let hideTimer: number | undefined
    const checkIdle = () => {
      idleTimer = undefined
      const remaining = idleDelay - (performance.now() - lastActivity)
      if (remaining > 0) {
        idleTimer = window.setTimeout(checkIdle, remaining)
        return
      }
      if (drag.current || celebrating.current) return
      setIdleMessage(idleMessages[Math.floor(Math.random() * idleMessages.length)])
      hideTimer = window.setTimeout(() => {
        hideTimer = undefined
        setIdleMessage('')
      }, idleMessageDuration)
    }
    const activity = () => {
      if (document.visibilityState !== 'visible' || !document.hasFocus()) return
      lastActivity = performance.now()
      if (hideTimer !== undefined) {
        window.clearTimeout(hideTimer)
        hideTimer = undefined
        setIdleMessage('')
      }
      idleTimer ??= window.setTimeout(checkIdle, idleDelay)
    }
    const stop = () => {
      window.clearTimeout(idleTimer)
      window.clearTimeout(hideTimer)
      idleTimer = hideTimer = undefined
    }
    const pause = () => { stop(); setIdleMessage('') }
    const visibilityChanged = () => document.visibilityState === 'visible' ? activity() : pause()
    const events = ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'input', 'scroll']
    for (const event of events) window.addEventListener(event, activity, { capture: true, passive: true })
    window.addEventListener('focus', activity)
    window.addEventListener('blur', pause)
    window.addEventListener(syncFoxCelebrateEvent, activity)
    document.addEventListener('visibilitychange', visibilityChanged)
    activity()
    return () => {
      stop()
      for (const event of events) window.removeEventListener(event, activity, true)
      window.removeEventListener('focus', activity)
      window.removeEventListener('blur', pause)
      window.removeEventListener(syncFoxCelebrateEvent, activity)
      document.removeEventListener('visibilitychange', visibilityChanged)
    }
  }, [canShowIdleMessage])

  useEffect(() => {
    if (!open) return
    closeButton.current?.focus()
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); launcher.current?.focus() } }
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [open])

  if (!enabled || !point || suppressed || modal) return null
  const size = foxSize()
  const rightSide = point.x + size / 2 > window.innerWidth / 2
  const gap = 12, margin = 12
  const availableWidth = rightSide ? point.x - gap - margin : window.innerWidth - point.x - size - gap - margin
  const tourTip = availableWidth >= 110 ? tip : null
  const visualState = dragging ? 'dragging' : tourTip ? 'talking' : state
  const speechPosition = rightSide ? { right: window.innerWidth - point.x + gap } : { left: point.x + size + gap }
  const bubbleWidth = Math.min(310, availableWidth)
  const maxBubbleHeight = window.innerHeight - margin * 2
  const belowHasMoreSpace = point.y + size / 2 <= window.innerHeight / 2
  const preferredTop = belowHasMoreSpace ? point.y : point.y + size - bubbleHeight
  const bubbleStyle = { width: bubbleWidth, maxHeight: maxBubbleHeight,
    left: rightSide ? point.x - gap - bubbleWidth : point.x + size + gap,
    top: Math.max(margin, Math.min(preferredTop, window.innerHeight - Math.min(bubbleHeight, maxBubbleHeight) - margin)) }
  function action(callback: () => void) { setOpen(false);  callback() }
  return createPortal(<div ref={root} className="sync-fox" data-state={visualState}>
    <div className={'sync-fox-idle-message' + (tourTip ? ' sync-fox-tour' : '')} data-fox-side={rightSide ? 'right' : 'left'}
      style={{
        ...speechPosition,
        top: tourTip ? `clamp(80px, ${point.y + size * .4}px, calc(100% - 80px))` : `clamp(48px, ${point.y + size * .4}px, calc(100% - 48px))`,
        maxWidth: Math.min(tourTip ? 256 : 210, Math.max(0, availableWidth)),
      }}>
      <div role="status">{tourTip ? <><strong>{tourTip.title}</strong><p>{tourTip.message}</p></> : canShowIdleMessage && availableWidth >= 110 ? idleMessage : ''}</div>
      {tourTip && <button type="button" onClick={skipTour}>Skip tour</button>}
    </div>
    {open && <section ref={bubble} className="sync-fox-bubble" style={bubbleStyle} id="sync-fox-shortcuts" role="dialog" aria-label="Sync the fox shortcuts">
      <header><div><h2>Hi{name ? ', ' + name : ''}!</h2><p>I’m Sync. Where shall we go?</p></div><button ref={closeButton} aria-label="Close fox shortcuts" onClick={() => { setOpen(false); launcher.current?.focus() }}><X size={18}/></button></header>
      <nav aria-label="Fox shortcuts">
        <button onClick={() => action(() => window.dispatchEvent(new Event(openCoachChatEvent)))}><Sparkles size={19}/><span>Ask AI chat<small>Workouts, meals & meal photos</small></span><ArrowUpRight size={16}/></button>
        <button onClick={() => action(onSettings)}><Settings size={19}/><span>Settings</span><ArrowUpRight size={16}/></button>
        <button onClick={() => action(onOnboarding)}><SlidersHorizontal size={19}/><span>Onboarding & preferences</span><ArrowUpRight size={16}/></button>
        <button onClick={() => action(onStreakPet || (() => {}))}><Flame size={19}/><span>Streak pet<small>Hatch & grow your companions</small></span><ArrowUpRight size={16}/></button>
      </nav>
      <footer><button onClick={() => setEnabled(false)}><Power size={16}/>Turn off Sync the fox</button><p>Turn me on again in Settings → Sync the fox.</p></footer>
    </section>}
    <button ref={launcher} className="sync-fox-launcher" style={{ left: point.x, top: point.y, width: size, height: size }} aria-label="Sync the fox shortcuts" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? 'sync-fox-shortcuts' : undefined} title="Sync the fox · drag to move" onClick={event => { if (event.detail !== 0 && didDrag.current) { didDrag.current = false; return }  setOpen(value => !value) }}
      onKeyDown={event => { const delta: Record<string, Point> = { ArrowLeft: { x: -window.innerWidth, y: 0 }, ArrowRight: { x: window.innerWidth, y: 0 }, ArrowUp: { x: 0, y: -20 }, ArrowDown: { x: 0, y: 20 } }; if (delta[event.key]) { event.preventDefault(); dock({ x: point.x + delta[event.key].x, y: point.y + delta[event.key].y }) } }}
      onPointerDown={event => { if (event.button !== 0) return; const bounds = event.currentTarget.getBoundingClientRect(); snapAnimation.current?.cancel(); const origin = { x: bounds.left, y: bounds.top }; setPoint(origin); drag.current = { id: event.pointerId, origin, start: { x: event.clientX, y: event.clientY }, moved: false }; didDrag.current = false; event.currentTarget.setPointerCapture(event.pointerId) }}
      onPointerMove={event => { const current = drag.current; if (!current || current.id !== event.pointerId) return; const x = event.clientX - current.start.x, y = event.clientY - current.start.y; if (Math.abs(x) + Math.abs(y) > 8) current.moved = true; if (current.moved) { setDragging(true); setOpen(false); setPoint(clamp({ x: current.origin.x + x, y: current.origin.y + y })) } }}
      onPointerUp={event => { if (drag.current?.id === event.pointerId) { const current = drag.current; const moved = current.moved; didDrag.current = moved; drag.current = null; setDragging(false); if (moved) dock({ x: current.origin.x + event.clientX - current.start.x, y: current.origin.y + event.clientY - current.start.y }); event.currentTarget.releasePointerCapture(event.pointerId); if (event.pointerType === 'touch' && !moved) { event.preventDefault(); didDrag.current = true;  setOpen(value => !value) } } }} onPointerCancel={() => { drag.current = null; setDragging(false); didDrag.current = true; dock(point) }}>
      <img src={'/mascot/sync/' + (reduced ? 'idle-still.png' : tourTip ? 'talking.gif' : visualState + '.webp')} width={size} height={size} alt="" draggable={false}/>
    </button>
  </div>, document.body)
}

function useFoxTour(key: string | undefined, page: TourPage | undefined, canSpeak: boolean) {
  const scope = key ? 'fitsync-fox-tour:' + key + ':' : ''
  const [current, setCurrent] = useState('')
  const memory = useRef(new Set<string>()).current
  const seen = (id: string) => {
    if (memory.has(id)) return true
    try { return localStorage.getItem(id) === '1' } catch { return false }
  }
  const mark = (id: string) => {
    memory.add(id)
    try { localStorage.setItem(id, '1') } catch { /* Remember it for this visit. */ }
  }

  useEffect(() => {
    setCurrent('')
    if (!scope || !page || !canSpeak || seen(scope + 'skipped') || seen(scope + page)) return
    let showTimer: number | undefined
    let hideTimer: number | undefined
    const showWhenVisible = () => {
      window.clearTimeout(showTimer)
      if (document.visibilityState !== 'visible') return
      showTimer = window.setTimeout(() => {
        if (seen(scope + 'skipped') || seen(scope + page)) return
        mark(scope + page)
        setCurrent(scope + page)
        hideTimer = window.setTimeout(() => setCurrent(''), 14_000)
      }, 400)
    }
    showWhenVisible()
    document.addEventListener('visibilitychange', showWhenVisible)
    return () => {
      window.clearTimeout(showTimer)
      window.clearTimeout(hideTimer)
      document.removeEventListener('visibilitychange', showWhenVisible)
    }
  }, [scope, page, canSpeak])

  return {
    tip: canSpeak && page && current === scope + page ? tourTopics[page] : null,
    skipTour: () => { mark(scope + 'skipped'); setCurrent('') },
  }
}

export function SyncFoxSetting() {
  const [enabled, setEnabled] = useSyncFoxPreference()
  return <section className="sync-fox-setting" id="settings-sync-fox" aria-labelledby="sync-fox-setting-title"><img src="/mascot/sync/idle-still.png" alt="" width={64} height={64}/><div><h3 id="sync-fox-setting-title">Sync the fox</h3><p>A floating shortcut to AI chat, settings and your preferences.</p><small>Drag to move. Saved on this device.</small></div><button type="button" role="switch" aria-checked={enabled} aria-label="Sync the fox" onClick={() => setEnabled(!enabled)}><span/>{enabled ? 'On' : 'Off'}</button></section>
}
