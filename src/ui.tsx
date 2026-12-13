import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Coffee, type Roaster, fmtNo } from './db'

export function Sheet({ title, onClose, children, footer }: {
  title: string; onClose: () => void; children: ReactNode; footer?: ReactNode
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    document.body.classList.add('noscroll')
    return () => { window.removeEventListener('keydown', k); document.body.classList.remove('noscroll') }
  }, [onClose])
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Zamknij">✕</button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

export function Chips<T extends string | number>({ options, value, onChange }: {
  options: { value: T; label: string }[]; value: T | undefined; onChange: (v: T) => void
}) {
  return (
    <div className="chips">
      {options.map((o) => (
        <button type="button" key={String(o.value)} className={'chip' + (o.value === value ? ' on' : '')}
          onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  )
}

/** Pole z wieloma wartościami + podpowiedzi */
export function MultiInput({ value, onChange, suggestions, placeholder, extra }: {
  value: string[]; onChange: (v: string[]) => void; suggestions: string[]; placeholder?: string; extra?: ReactNode
}) {
  const [text, setText] = useState('')
  const add = (v: string) => {
    const t = v.trim()
    if (t && !value.some((x) => x.toLowerCase() === t.toLowerCase())) onChange([...value, t])
    setText('')
  }
  const matches = useMemo(() => {
    const q = text.trim().toLowerCase()
    if (!q) return []
    return suggestions.filter((s) => s.toLowerCase().includes(q) && !value.includes(s)).slice(0, 6)
  }, [text, suggestions, value])
  return (
    <div className="multi">
      <div className="multi-tags">
        {value.map((v) => (
          <span className="tag" key={v}>{v}<button type="button" onClick={() => onChange(value.filter((x) => x !== v))}>✕</button></span>
        ))}
        {extra}
      </div>
      <input value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(text) } }}
        onBlur={() => text.trim() && add(text)} />
      {matches.length > 0 && (
        <div className="suggest">
          {!matches.some((m) => m.toLowerCase() === text.trim().toLowerCase()) && (
            <button type="button" className="own" onMouseDown={(e) => { e.preventDefault(); add(text) }}>＋ Dodaj „{text.trim()}”</button>
          )}
          {matches.map((m) => <button type="button" key={m} onMouseDown={(e) => { e.preventDefault(); add(m) }}>{m}</button>)}
        </div>
      )}
    </div>
  )
}

/** Pole tekstowe z podpowiedziami (jedna wartość) */
export function SuggestInput({ value, onChange, suggestions, placeholder }: {
  value: string; onChange: (v: string) => void; suggestions: string[]; placeholder?: string
}) {
  const [focus, setFocus] = useState(false)
  const q = value.trim().toLowerCase()
  const exact = suggestions.some((s) => s.toLowerCase() === q)
  const matches = focus && q && !exact ? suggestions.filter((s) => s.toLowerCase().includes(q)).slice(0, 6) : []
  return (
    <div className="multi">
      <input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} />
      {matches.length > 0 && (
        <div className="suggest">
          <button type="button" className="own" onMouseDown={(e) => { e.preventDefault(); (e.currentTarget.closest('.multi')?.querySelector('input') as HTMLInputElement)?.blur() }}>
            ＋ Użyj „{value.trim()}”
          </button>
          {matches.map((m) => <button type="button" key={m} onMouseDown={(e) => { e.preventDefault(); onChange(m) }}>{m}</button>)}
        </div>
      )}
    </div>
  )
}

export function toLocalInput(iso: string) {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
export const fromLocalInput = (v: string) => new Date(v).toISOString()

export function DateTime({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  return <input type="datetime-local" value={toLocalInput(value)} onChange={(e) => e.target.value && onChange(fromLocalInput(e.target.value))} />
}

export function Stepper({ value, onChange, min = 0, step = 1 }: { value: number; onChange: (n: number) => void; min?: number; step?: number }) {
  return (
    <div className="stepper">
      <button type="button" onClick={() => onChange(Math.max(min, +(value - step).toFixed(2)))}>−</button>
      <input type="number" inputMode="decimal" value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <button type="button" onClick={() => onChange(+(value + step).toFixed(2))}>+</button>
    </div>
  )
}

export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', year: 'numeric' })
export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })
export const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })

export function useRoasters() {
  return useLiveQuery(() => db.roasters.orderBy('name').toArray(), []) ?? []
}
export function useRoasterMap() {
  const r = useRoasters()
  return useMemo(() => new Map(r.map((x) => [x.id!, x])), [r])
}

export function coffeeTitle(c: Coffee | undefined, roasters: Map<number, Roaster>) {
  if (!c) return '—'
  const r = c.roasterId ? roasters.get(c.roasterId)?.name : undefined
  return r ? `${r} · ${c.name}` : c.name
}

export function CoffeeLine({ c, roasters }: { c: Coffee; roasters: Map<number, Roaster> }) {
  const r = c.roasterId ? roasters.get(c.roasterId)?.name : undefined
  const meta = [c.countries.join(', '), c.process].filter(Boolean).join(' · ')
  return (
    <div className="coffee-line">
      {c.photo ? <img src={c.photo} alt="" /> : <div className="ph">☕</div>}
      <div>
        <div className="cl-name">{c.name}</div>
        <div className="cl-meta">{[r, meta].filter(Boolean).join(' — ')}</div>
      </div>
    </div>
  )
}

export function BagBadge({ no }: { no: number }) {
  return <span className="badge">{fmtNo(no)}</span>
}

export async function resizeImage(file: File, max = 900): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const s = Math.min(1, max / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * s)
    c.height = Math.round(img.height * s)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.82)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}

export function toast(msg: string) {
  const el = document.createElement('div')
  el.className = 'toast'
  el.textContent = msg
  document.body.appendChild(el)
  setTimeout(() => el.classList.add('show'), 10)
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300) }, 2200)
}

/** Do porównywania nazw: bez wielkości liter, polskich znaków i nadmiarowych spacji */
export const norm = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/\s+/g, ' ').trim()
