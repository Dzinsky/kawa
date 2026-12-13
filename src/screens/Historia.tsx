import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Drink, PLACES, type Place, hasJournal } from '../db'
import { Chips, Empty, fmtDay } from '../ui'
import { DrinkList, DrinkForm } from './Start'

export function Historia() {
  const [month, setMonth] = useState(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` })
  const [place, setPlace] = useState<Place | 'all' | 'journal'>('all')
  const [edit, setEdit] = useState<Drink | null>(null)
  const [y, m] = month.split('-').map(Number)
  const from = new Date(y, m - 1, 1).toISOString(), to = new Date(y, m, 1).toISOString()
  const drinks = useLiveQuery(() => db.drinks.where('date').between(from, to).reverse().sortBy('date'), [from, to]) ?? []
  const filtered = place === 'all' ? drinks : place === 'journal' ? drinks.filter((d) => hasJournal(d.journal)) : drinks.filter((d) => d.place === place)
  const days = useMemo(() => {
    const g = new Map<string, Drink[]>()
    for (const d of filtered) { const k = new Date(d.date).toDateString(); g.set(k, [...(g.get(k) ?? []), d]) }
    return [...g.values()]
  }, [filtered])
  const shift = (n: number) => { const d = new Date(y, m - 1 + n, 1); setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`) }
  const label = new Date(y, m - 1, 1).toLocaleDateString('pl-PL', { month: 'long', year: 'numeric' })

  return (
    <div className="screen">
      <div className="month-nav">
        <button className="icon-btn" onClick={() => shift(-1)}>‹</button>
        <b>{label}</b> <span className="muted">· {filtered.length} kaw</span>
        <button className="icon-btn" onClick={() => shift(1)}>›</button>
      </div>
      <Chips value={place} onChange={setPlace} options={[{ value: 'all' as const, label: 'Wszystkie' }, ...PLACES.map((p) => ({ value: p.id, label: p.icon + ' ' + p.label })), { value: 'journal' as const, label: '📓 Journal' }]} />
      {days.map((ds) => (
        <div key={ds[0].date}>
          <h3 className="section">{fmtDay(ds[0].date)} <span className="muted">· {ds.length}</span></h3>
          <DrinkList drinks={ds} onEdit={setEdit} />
        </div>
      ))}
      {days.length === 0 && <Empty>Brak wpisów w tym miesiącu.</Empty>}
      {edit && <DrinkForm initial={edit} onClose={() => setEdit(null)} />}
    </div>
  )
}
