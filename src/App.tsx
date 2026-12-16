import { useState } from 'react'
import { Start } from './screens/Start'
import { Magazyn } from './screens/Magazyn'
import { Katalog } from './screens/Katalog'
import { Historia } from './screens/Historia'
import { Statystyki } from './screens/Statystyki'
import { Ustawienia } from './screens/Ustawienia'
import { useSync } from './sync'

const TABS = [
  { id: 'start', label: 'Kawa', icon: '☕', C: Start },
  { id: 'magazyn', label: 'Magazyn', icon: '🧊', C: Magazyn },
  { id: 'katalog', label: 'Katalog', icon: '📚', C: Katalog },
  { id: 'historia', label: 'Historia', icon: '🗓', C: Historia },
  { id: 'stats', label: 'Statystyki', icon: '📊', C: Statystyki },
] as const

export default function App() {
  const [tab, setTab] = useState<string>('start')
  const [settings, setSettings] = useState(false)
  const cur = TABS.find((t) => t.id === tab)!
  const Screen = settings ? Ustawienia : cur.C
  const sync = useSync()
  const dot = { idle: '☁️', syncing: '⏳', error: '⚠️', offline: '📴', off: '' }[sync.status]
  return (
    <div className="app">
      <header className="top">
        <h1>{settings ? 'Ustawienia' : cur.id === 'start' ? 'Kawa ☕' : cur.label}</h1>
        <span className="grow" />
        {dot && <button className="icon-btn sync-dot" title="Chmura" onClick={() => setSettings(true)}>{dot}</button>}
        <button className="icon-btn" onClick={() => setSettings(!settings)} aria-label="Ustawienia">{settings ? '✕' : '⚙️'}</button>
      </header>
      <main><Screen /></main>
      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.id} className={!settings && tab === t.id ? 'on' : ''} onClick={() => { setTab(t.id); setSettings(false) }}>
            <span>{t.icon}</span><small>{t.label}</small>
          </button>
        ))}
      </nav>
    </div>
  )
}
