'use client'

import '@/app/card-heading.css'

import { useEffect, useId, useRef, useState } from 'react'
import { ArrowUpRight, BookOpen, ChevronLeft, ChevronRight } from 'lucide-react'
import { learningArticles } from '@/lib/learning-articles'
import { ArticlePublisherIcon } from './article-publisher-icon'
import '@/app/learning-articles.css'

// Illustrative photography, separate from the linked publisher's article imagery.
const articlePhotos: Record<string, string> = {
  'start-moving': 'movement', 'balanced-diet': 'nutrition', warmup: 'stretching',
  intensity: 'movement', labels: 'vegetables', sleep: 'sleep', resistance: 'strength',
  supplements: 'nutrition', 'sleep-stages': 'sleep', 'teen-movement': 'movement',
  'teen-nutrition': 'vegetables', stretching: 'stretching', 'strength-flexibility': 'strength',
  calcium: 'nutrition', 'sleep-habits': 'sleep', 'training-frequency': 'strength',
  'energy-equations': 'vegetables',
}

export function LearningArticles() {
  const id=useId(),titleId=id+"-title",helpId=id+"-expertise"
  const grid=useRef<HTMLDivElement>(null),activeRef=useRef(0)
  const [topic,setTopic]=useState('All topics'),[level,setLevel]=useState('All levels'),[active,setActive]=useState(0)
  const filtered=learningArticles.filter(article=>(topic==='All topics'||article.topic===topic)&&(level==='All levels'||article.level===level))
  const current=Math.min(active,Math.max(0,filtered.length-1))
  function goTo(index:number,smooth=true){
    const container=grid.current
    const next=Math.max(0,Math.min(index,(container?.children.length??1)-1))
    const card=container?.children[next] as HTMLElement|undefined
    if(!container||!card)return
    activeRef.current=next
    setActive(next)
    container.scrollTo({left:card.offsetLeft+card.offsetWidth/2-container.clientWidth/2,behavior:smooth&&!matchMedia('(prefers-reduced-motion: reduce)').matches?'smooth':'instant'})
  }
  function updateActive(){
    const container=grid.current
    if(!container)return
    const center=container.scrollLeft+container.clientWidth/2
    let closest=0,distance=Infinity
    Array.from(container.children).forEach((child,index)=>{
      const card=child as HTMLElement,delta=Math.abs(card.offsetLeft+card.offsetWidth/2-center)
      if(delta<distance){closest=index;distance=delta}
    })
    activeRef.current=closest
    setActive(closest)
  }
  useEffect(()=>{
    goTo(0,false)
    const container=grid.current
    if(!container)return
    const observer=new ResizeObserver(()=>goTo(activeRef.current,false))
    observer.observe(container)
    return()=>observer.disconnect()
  },[topic,level])
  function clearFilters(){setTopic('All topics');setLevel('All levels');goTo(0,false)}
  return <section className="sc-learning" aria-labelledby={titleId}>
    <header className="sc-learning-header fitsync-card-heading"><BookOpen className="fitsync-card-heading-icon" size={22}/><div><h3 id={titleId}>Learn &amp; improve</h3><p>Start with the basics. Explore the details when you are ready.</p></div><button className="sc-learning-clear" type="button" onClick={clearFilters}>Clear filters</button><svg viewBox="0 0 360 120" fill="none" aria-hidden="true"><path d="M380 20H210c-55 0-55 65-110 65H-20M380 34H216c-55 0-55 65-110 65H-20"/><path d="M278 54h26v40l-13-6-13 6V54Z"/></svg></header>
    <div className="sc-learning-content">
      <div className="sc-learning-filters"><label>Topic<select aria-label="Article topic" value={topic} onChange={event=>{setTopic(event.target.value);setActive(0)}}>{['All topics','Workout','Nutrition','Recovery'].map(value=><option key={value}>{value}</option>)}</select></label><label>Expertise level<select aria-label="Article expertise level" aria-describedby={helpId} value={level} onChange={event=>{setLevel(event.target.value);setActive(0)}}>{['All levels','Beginner','Intermediate','Advanced'].map(value=><option key={value}>{value}</option>)}</select></label><p className="sc-learning-count" role="status">{filtered.length?`${filtered.length} articles`:'No articles match these filters.'}</p></div>
      {filtered.length>0&&<nav className="sc-learning-carousel-controls" aria-label="Article carousel controls"><p role="status" aria-live="polite">Article {current+1} of {filtered.length}<span>Swipe or use the arrows to browse.</span></p><div><button type="button" aria-label="Previous article" aria-controls={id+"-track"} disabled={current===0} onClick={()=>goTo(current-1)}><ChevronLeft size={20}/></button><button type="button" aria-label="Next article" aria-controls={id+"-track"} disabled={current===filtered.length-1} onClick={()=>goTo(current+1)}><ChevronRight size={20}/></button></div></nav>}
      <div className="sc-learning-grid" id={id+"-track"} ref={grid} role="group" aria-roledescription="carousel" aria-label="Article collection" tabIndex={0} onScroll={updateActive} onKeyDown={event=>{if(event.key==='ArrowRight'||event.key==='ArrowLeft'){event.preventDefault();goTo(activeRef.current+(event.key==='ArrowRight'?1:-1))}}}>{filtered.map((article,index)=><article className={'sc-learning-article sc-learning-'+article.topic.toLowerCase()+(current===index?' is-featured':'')} key={article.id} aria-roledescription="slide" aria-label={`${index+1} of ${filtered.length}`} onClick={event=>{if(!(event.target as HTMLElement).closest('a,button'))goTo(index)}} onFocusCapture={()=>{if(activeRef.current!==index)goTo(index)}}><img className="sc-learning-photo" src={`/article-photos/${articlePhotos[article.id]}.webp`} alt="" aria-hidden="true" width={900} height={700} loading="lazy" decoding="async"/><div className="sc-learning-tags"><span>{article.topic}</span><span>{article.level}</span></div><h4>{article.title}</h4><p>{article.description}</p><footer className="sc-learning-footer"><div className="sc-learning-publisher"><ArticlePublisherIcon source={article.source}/><span className="sc-learning-source">From <strong>{article.source}</strong></span></div><a href={article.url} target="_blank" rel="noopener noreferrer" aria-label={`Read ${article.title} on ${article.source} (opens in a new tab)`}>Read article<ArrowUpRight size={16}/></a></footer></article>)}</div>
      {filtered.length===0&&<div className="sc-learning-empty"><BookOpen size={26}/><p>No articles for this topic and expertise level yet. Try All levels or another topic.</p><button type="button" onClick={clearFilters}>Show all articles</button></div>}
      <details className="sc-learning-about"><summary>About this collection</summary><p id={helpId}>Start with all topics and levels, or choose a topic and your familiarity: Beginner for foundations, Intermediate for applying the basics, Advanced for deeper guidance. Levels are browsing guides, not personal assessments. Articles open on the publisher’s website and require internet access. Sources checked November 21, 2026. General education; linking does not imply endorsement or professional review of FitSync.</p></details>
    </div>
  </section>
}
