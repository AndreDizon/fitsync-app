'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import '@/app/library-catalog-section.css'

export function LibraryCatalogSection({ children, label }: { children: ReactNode; label: string }) {
  const section = useRef<HTMLElement>(null)
  useEffect(() => {
    const element = section.current
    if (!element) return
    const canvas = element.closest('.content-wrap') || element.closest('.app-shell') || element.parentElement
    if (!canvas) return
    // Paint to the app canvas edges while keeping the catalog's existing width.
    const measure = () => {
      const content = element.getBoundingClientRect(), bounds = canvas.getBoundingClientRect()
      element.style.setProperty('--catalog-left', `${Math.max(0, content.left - bounds.left)}px`)
      element.style.setProperty('--catalog-right', `${Math.max(0, bounds.right - content.right)}px`)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(canvas)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return <section ref={section} className="library-catalog-band" aria-label={label}>{children}</section>
}
