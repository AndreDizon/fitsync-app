'use client'

import { ArrowUpRight, Check, ChevronDown, Flag, Palette, ShieldCheck, UserRound } from 'lucide-react'
import { homeThemes, type HomeTheme } from './home-theme-preview'
import { NotificationSettings } from './notification-settings'
import { AccountSecuritySettings } from './account-security-settings'
import { PlanSignout } from './plan-signout'
import { scrollToProgressSection } from '@/lib/progress-section-navigation'
import '@/app/settings-workspace.css'
import { SyncFoxSetting } from './sync-fox'

const appearances = homeThemes

export function SettingsWorkspace({ userName, userEmail, initials, theme, setTheme, onEditAccount }: {
  userName: string; userEmail: string; initials: string; theme: HomeTheme;
  setTheme: (theme: HomeTheme) => void; onProgress: () => void; onEditAccount: () => void;
}) {
  return <div className="page settings-page st-workspace">
    <p className="eyebrow">YOUR ACCOUNT · YOUR PREFERENCES</p>
    <h1>Make FitSync fit you.</h1>
    <p className="muted intro">Your account, training preferences and app appearance, all in one place.</p>

    <nav className="st-shortcuts" aria-label="Settings sections" onClick={scrollToProgressSection}>
      <a href="#settings-account"><UserRound size={16}/>Account</a>
      <a href="#settings-planning"><Flag size={16}/>Planning</a>
      <a href="#settings-appearance"><Palette size={16}/>Appearance</a>
      <a href="#settings-notifications">Notifications</a>
      <a href="#settings-security"><ShieldCheck size={16}/>Security</a>
    </nav>

    <div className="st-layout">
      <div className="st-account-planning">
      <section className="st-card st-account" id="settings-account" aria-labelledby="st-account-title">
        <header className="st-card-heading"><span className="st-icon"><UserRound size={21}/></span><div><h2 id="st-account-title">Your account</h2><p>Your username and email.</p></div></header>
        <div className="st-account-body">
          <div className="st-identity"><span className="st-avatar" aria-hidden="true">{initials}</span><div><strong>{userName || 'FitSync member'}</strong><span className="st-account-email">{userEmail || 'Email not provided'}</span></div></div>
          <button type="button" className="st-primary st-edit-username" aria-haspopup="dialog" onClick={onEditAccount}>Edit username<ArrowUpRight size={16}/></button>
        </div>
      </section>

      <section className="st-card st-planning" id="settings-planning" aria-labelledby="st-planning-title">
        <header className="st-card-heading"><span className="st-icon"><Flag size={21}/></span><div><h2 id="st-planning-title">Planning preferences</h2><p>Workouts and meals that fit your routine.</p></div></header>
        <div className="st-card-body">
          <p>Change your goals, workout schedule, equipment and food preferences.</p>
          <button className="st-primary" onClick={() => window.location.assign('/onboarding')}>Edit preferences<ArrowUpRight size={17}/></button>
          <p className="st-caption">Applies to new plans. Existing entries stay unchanged.</p>
        </div>
      </section>

      </div>
      <details className="st-card st-appearance st-collapsible" id="settings-appearance" aria-labelledby="st-appearance-title">
        <summary className="st-card-heading"><span className="st-icon"><Palette size={21}/></span><div><h2 id="st-appearance-title">Find your look.</h2><p>A brighter day or a quieter night. Your choice.</p></div><ChevronDown className="st-collapse-chevron" size={20} aria-hidden="true"/></summary>
        <div className="st-card-body">
          <fieldset className="st-theme-options"><legend>Choose an app theme</legend>{appearances.map(option => <label className={'st-theme-option' + (theme === option.id ? ' is-selected' : '')} key={option.id}>
            <input type="radio" name="settings-theme" value={option.id} checked={theme === option.id} onChange={() => setTheme(option.id)}/>
            <span className={'st-theme-preview st-theme-' + option.id} style={{backgroundColor:option.base,backgroundImage:option.image}} aria-hidden="true"><span className="st-preview-header" style={{background:option.header}}/><span className="st-preview-content"><i/><i/></span><span className="st-preview-button"/></span>
            <span className="st-theme-copy"><strong>{option.name}</strong><small>{option.description}</small></span>
            <span className="st-theme-check" aria-hidden="true">{theme === option.id && <Check size={14}/>}</span>
          </label>)}</fieldset>
          <p className="st-caption" role="status">{appearances.find(option => option.id === theme)?.name} is applied. Your choice is saved on this device.</p>
        </div>
      </details>

      <SyncFoxSetting/>
      <NotificationSettings/>
      <AccountSecuritySettings/>
    </div>
    <section className="st-session" aria-label="Sign out of FitSync"><div><h2>Done for now?</h2><p>Sign out of this account on this device.</p></div><PlanSignout/></section>
  </div>
}
