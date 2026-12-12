import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Drink, type Place, PLACES, saveDrink, nowIso, getSettings, bagActive, fmtNo, deleteDrink, type Cafe } from '../db'
import { Sheet, Field, Chips, DateTime, MultiInput, CoffeeLine, useRoasterMap, coffeeTitle, fmtTime, toast, BagBadge } from '../ui'
import { CoffeePicker, roasterIdByName } from '../forms'

export function Start() {
  const [form, setForm] = useState<Drink | null>(null)
  const start = new Date(); start.setHours(0, 0, 0, 0)
  const today = useLiveQuery(() => db.drinks.where('date').aboveOrEqual(start.toISOString()).reverse().sortBy('date'), [start.toDateString()]) ?? []
  const yearCount = useLiveQuery(() => db.drinks.where('date').aboveOrEqual(new Date(new Date().getFullYear(), 0, 1).toISOString()).count(), []) ?? 0

  const tap = async (place: Place) => {
    if (place === 'biuro' || place === 'bandzie') {
      await saveDrink({ date: nowIso(), place })
      toast(`${PLACES.find((p) => p.id === place)!.icon} +1 kawa zapisana`)
      return
    }
    const s = await getSettings()
    setForm({ date: nowIso(), place, methodId: place === 'dom' ? s.defaultMethodId : undefined, grams: s.doseG })
  }

  return (
    <div className="screen">
      <div className="hero">
        <div className="hero-num">{today.length}</div>
        <div className="hero-label">{today.length === 1 ? 'kawa dziś' : 'kaw dziś'} · {yearCount} w {new Date().getFullYear()}</div>
      </div>
      <h3 className="section">Wypiłem kawę…</h3>
      <div className="tiles">
        {PLACES.map((p) => (
          <button key={p.id} className={'tile tile-' + p.id} onClick={() => tap(p.id)}>
            <span className="tile-icon">{p.icon}</span>
            <span className="tile-label">{p.label}</span>
            {(p.id === 'biuro' || p.id === 'bandzie') && <span className="tile-sub">+1</span>}
          </button>
        ))}
      </div>
      {today.length > 0 && <>
        <h3 className="section">Dzisiaj</h3>
        <DrinkList drinks={today} onEdit={setForm} />
      </>}
      {form && <DrinkForm initial={form} onClose={() => setForm(null)} />}
    </div>
  )
}

export function DrinkList({ drinks, onEdit }: { drinks: Drink[]; onEdit: (d: Drink) => void }) {
  const roasters = useRoasterMap()
  const coffees = useLiveQuery(() => db.coffees.toArray(), []) ?? []
  const bags = useLiveQuery(() => db.bags.toArray(), []) ?? []
  const cafes = useLiveQuery(() => db.cafes.toArray(), []) ?? []
  const methods = useLiveQuery(() => db.methods.toArray(), []) ?? []
  const cm = new Map(coffees.map((c) => [c.id!, c]))
  const bm = new Map(bags.map((b) => [b.id!, b]))
  return (
    <div className="list">
      {drinks.map((d) => {
        const p = PLACES.find((x) => x.id === d.place)!
        const bag = d.bagId ? bm.get(d.bagId) : undefined
        const coffee = cm.get(d.coffeeId ?? bag?.coffeeId ?? -1)
        const cafe = cafes.find((c) => c.id === d.cafeId)
        const method = methods.find((m) => m.id === d.methodId)
        const sub = [cafe && `${cafe.name}${cafe.city ? ', ' + cafe.city : ''}`, method?.name, d.note].filter(Boolean).join(' · ')
        return (
          <button key={d.id} className="list-item drink" onClick={() => onEdit(d)}>
            <span className="d-time">{fmtTime(d.date)}</span>
            <span className="d-icon">{p.icon}</span>
            <span className="d-main">
              <span className="d-title">{bag && <BagBadge no={bag.catalogNo} />} {coffee ? coffeeTitle(coffee, roasters) : p.label}</span>
              {sub && <span className="d-sub">{sub}</span>}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export function DrinkForm({ initial, onClose }: { initial: Drink; onClose: () => void }) {
  const [d, setD] = useState<Drink>(initial)
  const set = <K extends keyof Drink>(k: K, v: Drink[K]) => setD((p) => ({ ...p, [k]: v }))
  const methods = useLiveQuery(() => db.methods.orderBy('order').toArray(), []) ?? []
  const bags = useLiveQuery(() => db.bags.toArray(), []) ?? []
  const coffees = useLiveQuery(() => db.coffees.toArray(), []) ?? []
  const cafes = useLiveQuery(() => db.cafes.toArray(), []) ?? []
  const recentCafeIds = useLiveQuery(async () => {
    const ds = await db.drinks.where('place').equals('kawiarnia').reverse().sortBy('date')
    return [...new Set(ds.map((x) => x.cafeId).filter(Boolean))] as number[]
  }, []) ?? []
  const roasters = useRoasterMap()
  const [picking, setPicking] = useState(false)
  const [newCafe, setNewCafe] = useState(false)
  const [cafeQ, setCafeQ] = useState('')

  const cm = useMemo(() => new Map(coffees.map((c) => [c.id!, c])), [coffees])
  const avail = bags.filter((b) => bagActive(b) || b.id === initial.bagId).sort((a, b) => b.portionsLeft - a.portionsLeft || a.catalogNo - b.catalogNo)
  const bag = bags.find((b) => b.id === d.bagId)
  const place = PLACES.find((p) => p.id === d.place)!
  const cafe = cafes.find((c) => c.id === d.cafeId)

  // domyślne źródło przy wyborze paczki
  useEffect(() => {
    if (!bag || d.id) return
    if (bag.portionsLeft > 0 && d.source !== 'paczka') set('source', 'porcja')
    else if (bag.portionsLeft === 0) set('source', 'paczka')
  }, [bag?.id]) // eslint-disable-line

  const cafeList = useMemo(() => {
    const q = cafeQ.trim().toLowerCase()
    const sorted = [...cafes].sort((a, b) => {
      const ia = recentCafeIds.indexOf(a.id!), ib = recentCafeIds.indexOf(b.id!)
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.name.localeCompare(b.name)
    })
    return q ? sorted.filter((c) => (c.name + ' ' + c.city).toLowerCase().includes(q)) : sorted.slice(0, 8)
  }, [cafes, cafeQ, recentCafeIds])

  const save = async () => {
    if (d.place === 'dom' && !d.bagId) { toast('Wybierz paczkę'); return }
    if (d.place === 'kawiarnia' && !d.cafeId) { toast('Wybierz kawiarnię'); return }
    const rec: Drink = { ...d }
    if (rec.place === 'dom') { rec.coffeeId = bag?.coffeeId; if (rec.source === 'porcja') rec.grams = bag?.portionG }
    else { delete rec.bagId; delete rec.source }
    if (rec.place !== 'dom' && rec.place !== 'kawiarnia' && rec.place !== 'inne') { delete rec.methodId; delete rec.coffeeId }
    await saveDrink(rec)
    toast(d.id ? 'Zapisano zmiany' : `${place.icon} Kawa zapisana`)
    onClose()
  }

  const remove = async () => {
    if (!d.id || !confirm('Usunąć ten wpis? Stan magazynu zostanie przywrócony.')) return
    await deleteDrink(d.id)
    toast('Usunięto wpis')
    onClose()
  }

  if (picking) {
    return <CoffeePicker onClose={() => setPicking(false)} onPick={(id) => set('coffeeId', id)}
      priorityRoasterIds={cafe?.roasterIds} title={cafe ? `Kawa w ${cafe.name}` : 'Jaka to kawa?'} />
  }
  if (newCafe) {
    return <CafeForm onClose={() => setNewCafe(false)} onSaved={(id) => set('cafeId', id)} initialName={cafeQ} />
  }

  const pickedCoffee = d.coffeeId ? cm.get(d.coffeeId) : undefined

  return (
    <Sheet title={`${place.icon} ${place.label}`} onClose={onClose}
      footer={<div className="row-btns">
        {d.id && <button className="btn danger" onClick={remove}>Usuń</button>}
        <button className="btn primary wide" onClick={save}>{d.id ? 'Zapisz' : 'Zapisz kawę'}</button>
      </div>}>

      {(d.place === 'biuro' || d.place === 'bandzie') && <p className="muted">Kawa liczona jako +1. Możesz poprawić datę i godzinę.</p>}

      {d.place === 'dom' && <>
        <Field label="Z której paczki?">
          <div className="bag-pick">
            {avail.map((b) => {
              const c = cm.get(b.coffeeId)
              return (
                <button key={b.id} className={'bag-opt' + (b.id === d.bagId ? ' on' : '')} onClick={() => set('bagId', b.id)}>
                  <BagBadge no={b.catalogNo} />
                  <span className="bo-name">{c?.name ?? '?'}</span>
                  <span className="bo-stock">{b.portionsLeft > 0 && `🧊 ${b.portionsLeft}`} {!b.packageFinished && `📦 ${Math.round(b.remainingG)} g`}</span>
                </button>
              )
            })}
            {avail.length === 0 && <div className="empty">Brak kaw w magazynie. Dodaj paczkę w zakładce Magazyn.</div>}
          </div>
        </Field>
        {bag && (
          <Field label="Skąd?">
            <Chips value={d.source}
              onChange={(v) => set('source', v)}
              options={[
                ...(bag.portionsLeft > 0 || d.source === 'porcja' ? [{ value: 'porcja' as const, label: `🧊 Porcja (${bag.portionG} g)` }] : []),
                ...(!bag.packageFinished || d.source === 'paczka' ? [{ value: 'paczka' as const, label: '📦 Z paczki' }] : []),
              ]} />
          </Field>
        )}
        {bag && d.source === 'paczka' && (
          <Field label="Ile gramów?">
            <input type="number" inputMode="decimal" value={d.grams ?? ''} onChange={(e) => set('grams', Number(e.target.value))} />
          </Field>
        )}
      </>}

      {d.place === 'kawiarnia' && <>
        <Field label="Kawiarnia">
          {cafe ? (
            <button className="list-item boxed" onClick={() => set('cafeId', undefined)}>
              <span><b>{cafe.name}</b> <span className="muted">{cafe.city}</span></span><span className="muted">zmień</span>
            </button>
          ) : <>
            <input className="search" placeholder="Szukaj kawiarni…" value={cafeQ} onChange={(e) => setCafeQ(e.target.value)} />
            <div className="chips">
              {cafeList.map((c) => <button key={c.id} className="chip" onClick={() => set('cafeId', c.id)}>{c.name}<small> {c.city}</small></button>)}
              <button className="chip add" onClick={() => setNewCafe(true)}>+ Nowa kawiarnia</button>
            </div>
          </>}
        </Field>
      </>}

      {(d.place === 'kawiarnia' || d.place === 'inne') && (
        <Field label={d.place === 'inne' ? 'Wiesz, co to za kawa? (opcjonalnie)' : 'Jaka kawa? (opcjonalnie)'}>
          <div className="row-btns">
            <button className="list-item boxed grow" onClick={() => setPicking(true)}>
              {pickedCoffee ? <CoffeeLine c={pickedCoffee} roasters={roasters} /> : <span className="muted">Wybierz z katalogu…</span>}
            </button>
            {pickedCoffee && <button className="icon-btn" onClick={() => set('coffeeId', undefined)}>✕</button>}
          </div>
        </Field>
      )}

      {(d.place === 'dom' || d.place === 'kawiarnia' || d.place === 'inne') && (
        <Field label="Metoda">
          <Chips value={d.methodId} onChange={(v) => set('methodId', v === d.methodId ? undefined : v)}
            options={methods.map((m) => ({ value: m.id!, label: m.name }))} />
        </Field>
      )}

      <Field label="Kiedy">
        <DateTime value={d.date} onChange={(v) => set('date', v)} />
      </Field>
      <Field label="Notatka (opcjonalnie)">
        <input value={d.note ?? ''} onChange={(e) => set('note', e.target.value || undefined)}
          placeholder={d.place === 'inne' ? 'np. u Marka, nonam na stacji' : ''} />
      </Field>
      {bag && d.place === 'dom' && <p className="muted small">Odejmie z magazynu {fmtNo(bag.catalogNo)}: {d.source === 'porcja' ? '1 porcję' : `${d.grams ?? 0} g`}.</p>}
    </Sheet>
  )
}

export function CafeForm({ initial, initialName, onClose, onSaved }: {
  initial?: Cafe; initialName?: string; onClose: () => void; onSaved?: (id: number) => void
}) {
  const [name, setName] = useState(initial?.name ?? initialName ?? '')
  const [city, setCity] = useState(initial?.city ?? '')
  const roasterMap = useRoasterMap()
  const [rs, setRs] = useState<string[]>([])
  const cities = useLiveQuery(async () => [...new Set((await db.cafes.toArray()).map((c) => c.city).filter(Boolean))], []) ?? []
  useEffect(() => {
    if (initial) setRs(initial.roasterIds.map((id) => roasterMap.get(id)?.name).filter(Boolean) as string[])
  }, [initial, roasterMap])

  const save = async () => {
    if (!name.trim()) { toast('Podaj nazwę'); return }
    const roasterIds: number[] = []
    for (const r of rs) { const id = await roasterIdByName(r); if (id) roasterIds.push(id) }
    const rec: Cafe = { ...initial, name: name.trim(), city: city.trim(), roasterIds }
    const id = rec.id ? (await db.cafes.put(rec), rec.id) : await db.cafes.add(rec)
    onSaved?.(id)
    onClose()
  }
  return (
    <Sheet title={initial ? 'Edytuj kawiarnię' : 'Nowa kawiarnia'} onClose={onClose}
      footer={<button className="btn primary wide" onClick={save}>Zapisz</button>}>
      <Field label="Nazwa"><input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
      <Field label="Miasto">
        <input value={city} onChange={(e) => setCity(e.target.value)} list="cities" />
        <datalist id="cities">{cities.map((c) => <option key={c} value={c} />)}</datalist>
      </Field>
      <Field label="Palarnie, z których korzysta" hint="Ich kawy będą podpowiadane jako pierwsze">
        <MultiInput value={rs} onChange={setRs} suggestions={[...roasterMap.values()].map((r) => r.name)} placeholder="Wpisz i Enter" />
      </Field>
    </Sheet>
  )
}
