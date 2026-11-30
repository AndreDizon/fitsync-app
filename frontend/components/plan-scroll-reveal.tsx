'use client'

import { useEffect, useRef, type ReactNode } from 'react'

/** Reveal each task once as the user scrolls; never delays plan interaction. */
export function PlanScrollReveal({ children }: { children: ReactNode }) {
  const element = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const card = element.current
    if (!card || !('IntersectionObserver' in window)) return
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
    let animation: Animation | undefined
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer.disconnect()
      if (!reducedMotion.matches) {
        animation = card.animate([
          { opacity: 0.08, transform: 'translateY(28px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ], { duration: 1100, easing: 'cubic-bezier(.22,1,.36,1)' })
      }
    }, { threshold: 0, rootMargin: '0px 0px -60px 0px' })
    const stopMotion = () => { if (reducedMotion.matches) animation?.cancel() }
    reducedMotion.addEventListener('change', stopMotion)
    observer.observe(card)
    return () => {
      observer.disconnect()
      animation?.cancel()
      reducedMotion.removeEventListener('change', stopMotion)
    }
  }, [])
  return <div ref={element} className="plan-scroll-reveal">{children}</div>
}
