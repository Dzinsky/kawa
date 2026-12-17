import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Coffee, type Cafe, type Roaster, coffeeType, fmtNo, bagActive } from '../db'
import { Sheet, Field, Chips, CoffeeLine, useRoasterMap, Empty, toast, fmtDate } from '../ui'
import { CoffeeForm, BagForm } from '../forms'
import { CafeForm, DrinkForm } from './Start'
import { JournalHistory } from '../journal'
import type { Drink } from '../db'

type Tab = 'kawy' | 'palarnie' | 'kawiarnie' | 'metody'

export function Katalog() {
  const [tab, setTab] = useState<Tab>('kawy')
  return (
    <div className="screen">
      <Chips value={tab} onChange={setTab} options={[
        { value: 'kawy', label: '☕ Kawy' }, { value: 'palarnie', label: '🔥 Palarnie' },
        { value: 'kawiarnie', label: '📍 Kawiarnie' }, { value: 'metody', label: '⚗️ Metody' },
      ]} />
      {tab === 'kawy' && <Kawy />}
      {tab === 'palarnie' && <Palarnie />}
      {tab === 'kawiarnie' && <Kawiarnie />}
      {tab === 'metody' && <Metody />}
    </div>
  )
}

function Kawy({ roasterFilter }: { roasterFilter?: number }) {
  const coffees = useLiveQuery(() => db.coffees.toArray(), []) ?? []
  const bags = useLiveQuery(() => db.bags.toArray(), []) ?? []
  const roasters = useRoasterMap()
  const [q, setQ] = useState('')
  const [owned, setOwned] = useState(roasterFilter == null)
  const stock = useMemo(() => {
    const m = new Map<number, { portions: number; grams: number; nos: number[] }>()
    for (const b of bags.filter(bagActive)) {
      const x = m.get(b.coffeeId) ?? { portions: 0, grams: 0, nos: [] }
      x.portions += b.portionsLeft; if (!b.packageFinished) x.grams += b.remainingG; x.nos.push(b.catalogNo)
      m.set(b.coffeeId, x)
    }
    return m
  }, [bags])
  const [open, setOpen] = useState<Coffee | null>(null)
  const [form, setForm] = useState<{ initial?: Partial<Coffee>; title?: string } | null>(null)
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return coffees
      .filter((c) => roasterFilter == null || c.roasterId === roasterFilter)
      .filter((c) => !owned || stock.has(c.id!))
      .filter((c) => !s || s.split(/\s+/).every((w) =>
        [c.name, roasters.get(c.roasterId!)?.name, ...c.countries, ...c.regions, c.process, ...c.varieties, c.packageNotes].join(' ').toLowerCase().includes(w)))
      .sort((a, b) => (roasters.get(a.roasterId!)?.name ?? '').localeCompare(roasters.get(b.roasterId!)?.name ?? '') || a.name.localeCompare(b.name))
  }, [coffees, q, roasters, roasterFilter, owned, stock])

  const ownedCount = coffees.filter((c) => stock.has(c.id!)).length
  return <>
    {roasterFilter == null && (
      <div className="seg">
        <button className={owned ? 'on' : ''} onClick={() => setOwned(true)}>Posiadane ({ownedCount})</button>
        <button className={!owned ? 'on' : ''} onClick={() => setOwned(false)}>Wszystkie ({coffees.length})</button>
      </div>
    )}
    <div className="toolbar">
      <input className="search" placeholder="Szukaj kawy…" value={q} onChange={(e) => setQ(e.target.value)} />
      <button className="btn primary" onClick={() => setForm({ initial: roasterFilter ? { roasterId: roasterFilter } : undefined })}>+ Kawa</button>
    </div>
    <div className="list">
      {list.map((c) => {
        const st = stock.get(c.id!)
        return (
          <button key={c.id} className="list-item col-item" onClick={() => setOpen(c)}>
            <CoffeeLine c={c} roasters={roasters} />
            {st && <span className="stock-line">{st.nos.sort((a, b) => a - b).map(fmtNo).join(' ')}{st.portions > 0 && ` · 🧊 ${st.portions}`}{st.grams > 0 && ` · 📦 ${Math.round(st.grams)} g`}</span>}
          </button>
        )
      })}
      {list.length === 0 && <Empty>{q.trim() ? 'Nic nie pasuje.'
        : owned ? (coffees.length ? 'Nie masz teraz żadnej kawy w magazynie. Paczkę dodasz w zakładce Magazyn albo w szczegółach kawy (📦 Nowa paczka).' : 'Katalog jest pusty.')
          : 'Katalog jest pusty. Kawy dodasz tu albo przy nowej paczce lub wizycie w kawiarni.'}</Empty>}
    </div>
    {open && <CoffeeDetail id={open.id!} onClose={() => setOpen(null)}
      onCopy={(c) => { setOpen(null); setForm({ initial: { ...c, id: undefined, createdAt: new Date().toISOString() }, title: 'Nowa kawa (kopia)' }) }} />}
    {form && <CoffeeForm initial={form.initial} title={form.title} onClose={() => setForm(null)} />}
  </>
}

export function CoffeeDetail({ id, onClose, onCopy }: { id: number; onClose: () => void; onCopy?: (c: Coffee) => void }) {
  const c = useLiveQuery(() => db.coffees.get(id), [id])
  const roasters = useRoasterMap()
  const bags = useLiveQuery(() => db.bags.where('coffeeId').equals(id).sortBy('catalogNo'), [id]) ?? []
  const drinks = useLiveQuery(() => db.drinks.where('coffeeId').equals(id).count(), [id]) ?? 0
  const [edit, setEdit] = useState(false)
  const [newBag, setNewBag] = useState(false)
  const [openDrink, setOpenDrink] = useState<Drink | null>(null)
  if (!c) return null
  if (edit) return <CoffeeForm initial={c} onClose={() => setEdit(false)} />
  if (newBag) return <BagForm coffeeId={id} onClose={() => setNewBag(false)} />
  if (openDrink) return <DrinkForm initial={openDrink} onClose={() => setOpenDrink(null)} />

  const del = async () => {
    if (bags.length || drinks) { toast('Kawa ma paczki lub wypicia, nie można usunąć'); return }
    if (confirm('Usunąć kawę z katalogu?')) { await db.coffees.delete(id); onClose() }
  }
  const rows: [string, string][] = [
    ['Palarnia', roasters.get(c.roasterId!)?.name ?? ''],
    ['Kraj', c.countries.join(', ')], ['Region', c.regions.join(', ')],
    ['Odmiana', [...c.varieties, ...(c.isBlend ? ['BLEND'] : [])].join(', ')], ['Typ', coffeeType(c)],
    ['Obróbka', c.process], ['Wysokość', c.altitude ? c.altitude + ' m n.p.m.' : ''],
    ['Palenie', c.roast], ['Noty z opakowania', c.packageNotes], ['Szczegóły', c.details],
  ]
  return (
    <Sheet title={c.name} onClose={onClose}
      footer={<div className="row-btns">
        <button className="btn primary grow" onClick={() => setNewBag(true)}>📦 Nowa paczka</button>
        {onCopy && <button className="btn" onClick={() => onCopy(c)} title="Kopiuj jako nową kawę">⧉ Kopiuj</button>}
        <button className="btn" onClick={() => setEdit(true)} title="Edytuj">✏️</button>
        <button className="btn danger" onClick={del} title="Usuń">🗑</button>
      </div>}>
      {c.photo && <img className="detail-photo" src={c.photo} alt="" />}
      <dl className="props">
        {rows.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      <h3 className="section">📓 Journal</h3>
      <JournalHistory coffeeId={id} onOpen={setOpenDrink} />
      <h3 className="section">Paczki ({bags.length}) · wypita {drinks}×</h3>
      <div className="list">
        {bags.map((b) => (
          <div key={b.id} className="list-item static">
            <span className="badge">{fmtNo(b.catalogNo)}</span>
            <span className="grow small">
              {b.roastDate ? `palona ${fmtDate(b.roastDate)}` : `dodana ${fmtDate(b.createdAt)}`}
              {b.price ? ` · ${b.price} zł` : ''} · {b.weightG} g
            </span>
            <span className="small">{bagActive(b) ? `🧊 ${b.portionsLeft}${b.packageFinished ? '' : ' 📦'}` : 'skończona'}</span>
          </div>
        ))}
        {bags.length === 0 && <Empty>Nie miałeś jeszcze paczki tej kawy.</Empty>}
      </div>
    </Sheet>
  )
}

function Palarnie() {
  const roasters = useLiveQuery(() => db.roasters.orderBy('name').toArray(), []) ?? []
  const coffees = useLiveQuery(() => db.coffees.toArray(), []) ?? []
  const [open, setOpen] = useState<Roaster | null>(null)
  const [edit, setEdit] = useState<Roaster | null>(null)
  const count = (id: number) => coffees.filter((c) => c.roasterId === id).length
  return <>
    <div className="toolbar"><span className="muted grow">Palarnia + jej stałe kawy = szybsze dodawanie w kawiarni.</span>
      <button className="btn primary" onClick={() => setEdit({ name: '' })}>+ Palarnia</button></div>
    <div className="list">
      {roasters.map((r) => (
        <button key={r.id} className="list-item" onClick={() => setOpen(r)}>
          <span className="grow"><b>{r.name}</b> {r.city && <span className="muted">{r.city}</span>}</span>
          <span className="muted">{count(r.id!)} kaw</span>
        </button>
      ))}
      {roasters.length === 0 && <Empty>Brak palarni.</Empty>}
    </div>
    {open && (
      <Sheet title={open.name} onClose={() => setOpen(null)}
        footer={<button className="btn" onClick={() => { setEdit(open); setOpen(null) }}>✏️ Edytuj palarnię</button>}>
        <Kawy roasterFilter={open.id} />
      </Sheet>
    )}
    {edit && <RoasterForm r={edit} onClose={() => setEdit(null)} />}
  </>
}

function RoasterForm({ r, onClose }: { r: Roaster; onClose: () => void }) {
  const [name, setName] = useState(r.name)
  const [city, setCity] = useState(r.city ?? '')
  const save = async () => {
    if (!name.trim()) return
    await db.roasters.put({ ...r, name: name.trim(), city: city.trim() || undefined })
    onClose()
  }
  return (
    <Sheet title={r.id ? 'Edytuj palarnię' : 'Nowa palarnia'} onClose={onClose}
      footer={<button className="btn primary wide" onClick={save}>Zapisz</button>}>
      <Field label="Nazwa"><input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
      <Field label="Miasto / kraj"><input value={city} onChange={(e) => setCity(e.target.value)} /></Field>
    </Sheet>
  )
}

function Kawiarnie() {
  const cafes = useLiveQuery(() => db.cafes.toArray(), []) ?? []
  const drinks = useLiveQuery(() => db.drinks.where('place').equals('kawiarnia').toArray(), []) ?? []
  const roasters = useRoasterMap()
  const [edit, setEdit] = useState<Cafe | 'new' | null>(null)
  const byCity = useMemo(() => {
    const m = new Map<string, Cafe[]>()
    for (const c of [...cafes].sort((a, b) => a.name.localeCompare(b.name))) {
      const k = c.city || 'Bez miasta'
      m.set(k, [...(m.get(k) ?? []), c])
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [cafes])
  return <>
    <div className="toolbar"><span className="grow" /><button className="btn primary" onClick={() => setEdit('new')}>+ Kawiarnia</button></div>
    {byCity.map(([city, cs]) => (
      <div key={city}>
        <h3 className="section">{city}</h3>
        <div className="list">
          {cs.map((c) => (
            <button key={c.id} className="list-item" onClick={() => setEdit(c)}>
              <span className="grow"><b>{c.name}</b><br /><span className="muted small">{c.roasterIds.map((id) => roasters.get(id)?.name).filter(Boolean).join(', ')}</span></span>
              <span className="muted">{drinks.filter((d) => d.cafeId === c.id).length}×</span>
            </button>
          ))}
        </div>
      </div>
    ))}
    {cafes.length === 0 && <Empty>Brak kawiarni. Dodasz je też w trakcie zapisywania kawy.</Empty>}
    {edit && <CafeForm initial={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
  </>
}

function Metody() {
  const methods = useLiveQuery(() => db.methods.orderBy('order').toArray(), []) ?? []
  const [name, setName] = useState('')
  const add = async () => {
    if (!name.trim()) return
    await db.methods.add({ name: name.trim(), order: (methods.at(-1)?.order ?? 0) + 1 })
    setName('')
  }
  const move = async (i: number, dir: -1 | 1) => {
    const a = methods[i], b = methods[i + dir]
    if (!a || !b) return
    await db.methods.update(a.id!, { order: b.order })
    await db.methods.update(b.id!, { order: a.order })
  }
  const rename = async (id: number, old: string) => {
    const n = prompt('Nowa nazwa', old)
    if (n?.trim()) await db.methods.update(id, { name: n.trim() })
  }
  return <>
    <div className="toolbar">
      <input className="search" placeholder="Nowa metoda, np. Origami" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
      <button className="btn primary" onClick={add}>Dodaj</button>
    </div>
    <div className="list">
      {methods.map((m, i) => (
        <div key={m.id} className="list-item static">
          <span className="grow" onClick={() => rename(m.id!, m.name)}>{m.name}</span>
          <button className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0}>↑</button>
          <button className="icon-btn" onClick={() => move(i, 1)} disabled={i === methods.length - 1}>↓</button>
        </div>
      ))}
    </div>
    <p className="muted small">Kolejność = kolejność przycisków przy zapisie kawy. Dotknij nazwy, aby ją zmienić.</p>
  </>
}
