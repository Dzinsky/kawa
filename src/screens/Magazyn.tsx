import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Bag, bagActive, fmtNo, portionBag, finishPackage, treat, adjust, getSettings, nowIso, deleteStockEvent, type StockType } from '../db'
import { Sheet, Field, Chips, DateTime, Stepper, CoffeeLine, useRoasterMap, toast, fmtDate, Empty } from '../ui'
import { BagForm, CoffeeForm } from '../forms'
import { DrinkForm } from './Start'
import type { Drink } from '../db'

type Action = 'portion' | 'treat' | 'finish' | 'adjust' | 'edit' | 'history'

export function Magazyn() {
  const bags = useLiveQuery(() => db.bags.orderBy('catalogNo').toArray(), []) ?? []
  const coffees = useLiveQuery(() => db.coffees.toArray(), []) ?? []
  const roasters = useRoasterMap()
  const cm = useMemo(() => new Map(coffees.map((c) => [c.id!, c])), [coffees])
  const [showAll, setShowAll] = useState(false)
  const [adding, setAdding] = useState(false)
  const [q, setQ] = useState('')
  const [act, setAct] = useState<{ bag: Bag; a: Action } | null>(null)
  const [menu, setMenu] = useState<Bag | null>(null)
  const [brew, setBrew] = useState<Drink | null>(null)
  const [editCoffee, setEditCoffee] = useState<number | null>(null)
  const startBrew = async (b: Bag) => {
    const s = await getSettings()
    setBrew({ date: nowIso(), place: 'dom', bagId: b.id, methodId: s.defaultMethodId, grams: s.doseG })
    setMenu(null)
  }

  const active = bags.filter(bagActive)
  const list = (showAll ? bags : active).filter((b) => {
    const s = q.trim().toLowerCase()
    if (!s) return true
    const c = cm.get(b.coffeeId)
    return [fmtNo(b.catalogNo), String(b.catalogNo), c?.name, roasters.get(c?.roasterId ?? -1)?.name, ...(c?.countries ?? [])].join(' ').toLowerCase().includes(s)
  })
  const totals = {
    bags: active.filter((b) => !b.packageFinished).length,
    portions: active.reduce((s, b) => s + b.portionsLeft, 0),
    coffees: new Set(active.map((b) => b.coffeeId)).size,
    grams: active.reduce((s, b) => s + b.remainingG + b.portionsLeft * b.portionG, 0),
  }

  return (
    <div className="screen">
      <div className="stats-row">
        <div><b>{totals.coffees}</b><span>kaw</span></div>
        <div><b>{totals.bags}</b><span>paczek</span></div>
        <div><b>{totals.portions}</b><span>porcji</span></div>
        <div><b>{(totals.grams / 1000).toFixed(2)}</b><span>kg</span></div>
      </div>
      <div className="toolbar">
        <input className="search" placeholder="Szukaj: numer, nazwa, kraj…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn primary" onClick={() => setAdding(true)}>+ Paczka</button>
      </div>
      <label className="check"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Pokaż też skończone</label>

      <div className="bags">
        {list.map((b) => {
          const c = cm.get(b.coffeeId)
          const done = !bagActive(b)
          return (
            <button key={b.id} className={'bag-card' + (done ? ' done' : '')} onClick={() => setMenu(b)}>
              <div className="bc-top">
                <span className="badge big">{fmtNo(b.catalogNo)}</span>
                {c && <CoffeeLine c={c} roasters={roasters} />}
              </div>
              <div className="bc-stock">
                <span className={b.packageFinished ? 'off' : ''}>📦 {b.packageFinished ? 'paczka skończona' : `paczka · ${Math.round(b.remainingG)} g`}</span>
                <span className={b.portionsLeft === 0 ? 'off' : b.portionsLeft <= 2 ? 'warn' : ''}>
                  🧊 {b.portionsLeft} × {b.portionG} g{b.portionsLeft > 0 && b.portionsLeft <= 2 ? ' ⚠️' : ''}
                </span>
              </div>
              {b.roastDate && <div className="bc-meta">palona {fmtDate(b.roastDate)}{b.price ? ` · ${b.price} zł` : ''}</div>}
            </button>
          )
        })}
        {list.length === 0 && <Empty>{bags.length === 0 ? 'Magazyn jest pusty. Dodaj pierwszą paczkę.' : 'Nic nie pasuje.'}</Empty>}
      </div>

      {menu && (
        <Sheet title={`${fmtNo(menu.catalogNo)} · ${cm.get(menu.coffeeId)?.name ?? ''}`} onClose={() => setMenu(null)}>
          <div className="menu">
            <button className="primary-item" onClick={() => startBrew(menu)} disabled={!bagActive(menu)}>☕ Zaparz</button>
            <button onClick={() => { setAct({ bag: menu, a: 'portion' }); setMenu(null) }} disabled={menu.packageFinished}>🧊 Poporcjuj</button>
            <button onClick={() => { setAct({ bag: menu, a: 'treat' }); setMenu(null) }} disabled={!bagActive(menu)}>🎁 Poczęstowałem</button>
            <button onClick={() => { setAct({ bag: menu, a: 'finish' }); setMenu(null) }} disabled={menu.packageFinished}>✅ Paczka skończona</button>
            <button onClick={() => { setAct({ bag: menu, a: 'adjust' }); setMenu(null) }}>🔧 Korekta stanu</button>
            <button onClick={() => { setAct({ bag: menu, a: 'history' }); setMenu(null) }}>📜 Historia paczki</button>
            <button onClick={() => { setAct({ bag: menu, a: 'edit' }); setMenu(null) }}>✏️ Edytuj paczkę</button>
            <button onClick={() => { setEditCoffee(menu.coffeeId); setMenu(null) }}>☕ Edytuj kawę</button>
          </div>
        </Sheet>
      )}

      {editCoffee != null && cm.get(editCoffee) && <CoffeeForm initial={cm.get(editCoffee)} onClose={() => setEditCoffee(null)} />}
      {brew && <DrinkForm initial={brew} onClose={() => setBrew(null)} />}
      {adding && <BagForm onClose={() => setAdding(false)} />}
      {act?.a === 'edit' && <BagForm initial={act.bag} onClose={() => setAct(null)} />}
      {act?.a === 'portion' && <PortionForm bag={act.bag} onClose={() => setAct(null)} />}
      {act?.a === 'treat' && <TreatForm bag={act.bag} onClose={() => setAct(null)} />}
      {act?.a === 'finish' && <FinishForm bag={act.bag} onClose={() => setAct(null)} />}
      {act?.a === 'adjust' && <AdjustForm bag={act.bag} onClose={() => setAct(null)} />}
      {act?.a === 'history' && <BagHistory bag={act.bag} onClose={() => setAct(null)} />}
    </div>
  )
}

function PortionForm({ bag, onClose }: { bag: Bag; onClose: () => void }) {
  const [g, setG] = useState(bag.portionG || 12)
  const [whole, setWhole] = useState(true)
  const [count, setCount] = useState(Math.floor(bag.remainingG / (bag.portionG || 12)))
  const [date, setDate] = useState(nowIso())
  useEffect(() => { getSettings().then((s) => { if (!bag.portionsLeft) setG(s.portionG) }) }, [bag.portionsLeft])
  useEffect(() => { if (whole) setCount(Math.floor(bag.remainingG / g)) }, [whole, g, bag.remainingG])
  const left = bag.remainingG - count * g
  const save = async () => {
    if (count <= 0) { toast('Podaj liczbę porcji'); return }
    await portionBag(bag.id!, count, g, whole, date)
    toast(`🧊 +${count} porcji ${fmtNo(bag.catalogNo)}`)
    onClose()
  }
  return (
    <Sheet title={`Poporcjuj ${fmtNo(bag.catalogNo)}`} onClose={onClose}
      footer={<button className="btn primary wide" onClick={save}>Zapisz porcjowanie</button>}>
      <p className="muted">W paczce jest ok. <b>{Math.round(bag.remainingG)} g</b>.</p>
      <Field label="Ile paczki porcjujesz?">
        <Chips value={whole ? 1 : 0} onChange={(v) => setWhole(v === 1)}
          options={[{ value: 1, label: 'Całą paczkę' }, { value: 0, label: 'Część' }]} />
      </Field>
      <div className="row2">
        <Field label="Liczba porcji"><Stepper value={count} onChange={setCount} /></Field>
        <Field label="Porcja (g)"><Stepper value={g} onChange={setG} step={0.5} min={1} /></Field>
      </div>
      <p className="muted small">
        {whole
          ? `Paczka zostanie oznaczona jako skończona${left > 0.5 ? ` (reszta ok. ${Math.round(left)} g nie trafi do porcji)` : ''}.`
          : `W paczce zostanie ok. ${Math.max(0, Math.round(left))} g.`}
      </p>
      <Field label="Data porcjowania"><DateTime value={date} onChange={setDate} /></Field>
    </Sheet>
  )
}

function TreatForm({ bag, onClose }: { bag: Bag; onClose: () => void }) {
  const [source, setSource] = useState<'porcja' | 'paczka'>(bag.portionsLeft > 0 ? 'porcja' : 'paczka')
  const [n, setN] = useState(source === 'porcja' ? 1 : bag.portionG)
  const [note, setNote] = useState('')
  const [date, setDate] = useState(nowIso())
  const save = async () => {
    await treat(bag.id!, source, n, date, note || undefined)
    toast('🎁 Poczęstunek zapisany')
    onClose()
  }
  return (
    <Sheet title={`🎁 Poczęstunek ${fmtNo(bag.catalogNo)}`} onClose={onClose}
      footer={<button className="btn primary wide" onClick={save}>Zapisz</button>}>
      <p className="muted">Odejmuje z magazynu, ale nie liczy się do Twoich wypitych kaw.</p>
      <Field label="Skąd?">
        <Chips value={source} onChange={(v) => { setSource(v); setN(v === 'porcja' ? 1 : bag.portionG) }}
          options={[
            ...(bag.portionsLeft > 0 ? [{ value: 'porcja' as const, label: `🧊 Porcje (${bag.portionsLeft})` }] : []),
            ...(!bag.packageFinished ? [{ value: 'paczka' as const, label: `📦 Z paczki (${Math.round(bag.remainingG)} g)` }] : []),
          ]} />
      </Field>
      <Field label={source === 'porcja' ? 'Ile porcji' : 'Ile gramów'}><Stepper value={n} onChange={setN} min={1} /></Field>
      <Field label="Kogo? (opcjonalnie)"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="np. Ania i Tomek" /></Field>
      <Field label="Kiedy"><DateTime value={date} onChange={setDate} /></Field>
    </Sheet>
  )
}

function FinishForm({ bag, onClose }: { bag: Bag; onClose: () => void }) {
  const [date, setDate] = useState(nowIso())
  const save = async () => { await finishPackage(bag.id!, date); toast('✅ Paczka skończona'); onClose() }
  return (
    <Sheet title={`Paczka ${fmtNo(bag.catalogNo)} skończona`} onClose={onClose}
      footer={<button className="btn primary wide" onClick={save}>Potwierdź</button>}>
      <p>Paczka zniknie z magazynu{bag.portionsLeft > 0 ? `, ale zostanie ${bag.portionsLeft} porcji` : ''}.</p>
      <Field label="Kiedy"><DateTime value={date} onChange={setDate} /></Field>
    </Sheet>
  )
}

function AdjustForm({ bag, onClose }: { bag: Bag; onClose: () => void }) {
  const [p, setP] = useState(bag.portionsLeft)
  const [g, setG] = useState(Math.round(bag.remainingG))
  const save = async () => { await adjust(bag.id!, p, g, nowIso()); toast('Stan poprawiony'); onClose() }
  return (
    <Sheet title={`Korekta ${fmtNo(bag.catalogNo)}`} onClose={onClose}
      footer={<button className="btn primary wide" onClick={save}>Zapisz</button>}>
      <p className="muted">Ustaw faktyczny stan, np. gdy znajdziesz zapomniane porcje.</p>
      <Field label="Porcje"><Stepper value={p} onChange={setP} /></Field>
      <Field label="Gramy w paczce"><Stepper value={g} onChange={setG} step={5} /></Field>
    </Sheet>
  )
}

const EV_LABEL: Record<StockType, string> = {
  portion: '🧊 Porcjowanie', finish: '✅ Paczka skończona', treat: '🎁 Poczęstunek', adjust: '🔧 Korekta', brew: '☕ Wypita',
}

function BagHistory({ bag, onClose }: { bag: Bag; onClose: () => void }) {
  const evs = useLiveQuery(() => db.stock.where('bagId').equals(bag.id!).reverse().sortBy('date'), [bag.id]) ?? []
  const del = async (id: number) => {
    if (confirm('Usunąć to zdarzenie i cofnąć jego wpływ na stan?')) await deleteStockEvent(id)
  }
  return (
    <Sheet title={`Historia ${fmtNo(bag.catalogNo)}`} onClose={onClose}>
      <p className="muted small">Dodana {fmtDate(bag.createdAt)} · {bag.weightG} g{bag.price ? ` · ${bag.price} zł` : ''}</p>
      <div className="list">
        {evs.map((e) => (
          <div key={e.id} className="list-item static">
            <span className="grow">
              <b>{EV_LABEL[e.type]}</b> <span className="muted small">{fmtDate(e.date)}</span>
              <br /><span className="small">
                {e.portions ? `${e.portions > 0 ? '+' : ''}${e.portions} porcji ` : ''}
                {e.grams ? `${e.grams > 0 ? '+' : ''}${Math.round(e.grams)} g ` : ''}
                {e.note ? `· ${e.note}` : ''}
              </span>
            </span>
            {e.type !== 'brew' && <button className="icon-btn" onClick={() => del(e.id!)}>🗑</button>}
          </div>
        ))}
        {evs.length === 0 && <Empty>Brak zdarzeń.</Empty>}
      </div>
    </Sheet>
  )
}
