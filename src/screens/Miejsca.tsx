import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Spot } from '../db'
import { Sheet, Field, Chips, CoffeeLine, useRoasterMap, toast, norm } from '../ui'
import { CoffeePicker } from '../forms'
import { useSpots } from './Start'

export function MiejscaSettings() {
  const spots = useSpots()
  const coffees = useLiveQuery(() => db.coffees.toArray(), []) ?? []
  const [edit, setEdit] = useState<Spot | null>(null)
  const move = async (i: number, dir: -1 | 1) => {
    const a = spots[i], b = spots[i + dir]
    if (!a || !b) return
    await db.spots.update(a.id!, { order: b.order })
    await db.spots.update(b.id!, { order: a.order })
  }
  const methods = useLiveQuery(() => db.methods.toArray(), []) ?? []
  const desc = (s: Spot) => {
    const c = typeof s.coffee === 'number' ? coffees.find((c) => c.id === s.coffee)?.name ?? '?' : s.coffee === 'speciality' ? 'Jakaś speciality' : 'NONAME'
    const m = methods.find((x) => x.id === s.methodId)?.name
    return [c, m, s.price && `${s.price} zł`].filter(Boolean).join(' · ')
  }
  return (
    <div className="card">
      <h3>📍 Miejsca (kategoria INNE)</h3>
      <p className="muted small">Każde miejsce może mieć domyślną kawę, metodę i cenę. Miejsca z „Szybko +1” mają przycisk na ekranie głównym.</p>
      <div className="list">
        {spots.map((s, i) => (
          <div key={s.id} className="list-item static">
            <button className="grow plain" onClick={() => setEdit(s)}>
              <b>{s.icon} {s.name}</b>{s.quick && <span className="pill" style={{ marginLeft: 6 }}>+1</span>}
              <br /><span className="muted small">{desc(s)}</span>
            </button>
            <button className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0}>↑</button>
            <button className="icon-btn" onClick={() => move(i, 1)} disabled={i === spots.length - 1}>↓</button>
          </div>
        ))}
      </div>
      <button className="btn" onClick={() => setEdit({ name: '', icon: '📍', coffee: 'noname', quick: false, order: (spots.at(-1)?.order ?? 0) + 1 })}>+ Nowe miejsce</button>
      {edit && <SpotForm spot={edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

const ICONS = ['📍', '🏢', '🎱', '🏡', '👪', '🚆', '⛽', '🏋️', '🎓', '🏖️', '✈️', '🍽️']

function SpotForm({ spot, onClose }: { spot: Spot; onClose: () => void }) {
  const [s, setS] = useState<Spot>(spot)
  const [picking, setPicking] = useState(false)
  const roasters = useRoasterMap()
  const coffee = useLiveQuery(() => (typeof s.coffee === 'number' ? db.coffees.get(s.coffee) : undefined), [s.coffee])
  const methods = useLiveQuery(() => db.methods.orderBy('order').toArray(), []) ?? []
  const used = useLiveQuery(() => (spot.id ? db.drinks.where('spotId').equals(spot.id).count() : 0), [spot.id]) ?? 0
  const mode = typeof s.coffee === 'number' ? 'katalog' : s.coffee === 'speciality' ? 'speciality' : 'noname'

  const save = async () => {
    if (!s.name.trim()) { toast('Podaj nazwę'); return }
    const dup = (await db.spots.toArray()).find((x) => x.id !== s.id && norm(x.name) === norm(s.name))
    if (dup) { toast(`Miejsce „${dup.name}” już istnieje`); return }
    const rec = { ...s, name: s.name.trim() }
    if (rec.coffee === undefined) rec.coffee = 'noname'
    await db.spots.put(rec)
    onClose()
  }
  const del = async () => {
    if (used) { toast(`Miejsce ma ${used} wpisów, nie można usunąć`); return }
    if (confirm('Usunąć miejsce?')) { await db.spots.delete(spot.id!); onClose() }
  }
  if (picking) return <CoffeePicker onClose={() => setPicking(false)} onPick={(id) => setS({ ...s, coffee: id })} title={`Kawa dla: ${s.name || 'miejsce'}`} />

  return (
    <Sheet title={spot.id ? 'Edytuj miejsce' : 'Nowe miejsce'} onClose={onClose}
      footer={<div className="row-btns">
        {spot.id && <button className="btn danger" onClick={del}>Usuń</button>}
        <button className="btn primary wide" onClick={save}>Zapisz</button>
      </div>}>
      <Field label="Nazwa"><input value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} placeholder="np. U Tomka" autoFocus={!spot.id} /></Field>
      <Field label="Ikona">
        <div className="chips">
          {ICONS.map((i) => <button key={i} className={'chip' + (s.icon === i ? ' on' : '')} onClick={() => setS({ ...s, icon: i })}>{i}</button>)}
        </div>
      </Field>
      <Field label="Domyślna kawa">
        <Chips value={mode} onChange={(v) => {
          if (v === 'noname') setS({ ...s, coffee: 'noname' })
          else if (v === 'speciality') setS({ ...s, coffee: 'speciality' })
          else setPicking(true)
        }} options={[{ value: 'noname', label: 'NONAME' }, { value: 'speciality', label: 'Jakaś speciality' }, { value: 'katalog', label: 'Z katalogu' }]} />
      </Field>
      {coffee && <button className="list-item boxed" onClick={() => setPicking(true)}><CoffeeLine c={coffee} roasters={roasters} /></button>}
      <Field label="Domyślna metoda">
        <Chips value={s.methodId ?? 0} onChange={(v) => setS({ ...s, methodId: v || undefined })}
          options={[{ value: 0, label: 'Brak' }, ...methods.map((m) => ({ value: m.id!, label: m.name }))]} />
      </Field>
      <Field label="Cena kawy (zł, opcjonalnie)" hint="Podstawia się przy każdej kawie tutaj (też przy Szybko +1). Puste = za darmo.">
        <input inputMode="decimal" value={s.price ?? ''} placeholder="np. 7"
          onChange={(e) => { const v = e.target.value.replace(',', '.').trim(); setS({ ...s, price: v && Number(v) ? Number(v) : undefined }) }} />
      </Field>
      <label className="check"><input type="checkbox" checked={s.quick} onChange={(e) => setS({ ...s, quick: e.target.checked })} /> Szybko +1 na ekranie głównym</label>
      {spot.id && <p className="muted small">Wypitych tu kaw: {used}</p>}
    </Sheet>
  )
}
