import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  db, type Drink, type Place, type Spot, type Coffee, type Roaster, PLACES, saveDrink, nowIso, getSettings, bagActive, fmtNo,
  deleteDrink, type Cafe, COUNTRIES, PROCESSES, VARIETIES, hasJournal, stepsWater,
} from '../db'
import { Sheet, Field, Chips, DateTime, Stepper, MultiInput, SuggestInput, CoffeeLine, useRoasterMap, coffeeTitle, fmtTime, toast, BagBadge, norm } from '../ui'
import { CoffeePicker, roasterIdByName } from '../forms'
import { JournalSection, enforceSingleBest } from '../journal'

/** Domyślna kawa zapisanego miejsca */
export function spotCoffee(s?: Spot): Partial<Drink> {
  const m: Partial<Drink> = { ...(s?.methodId ? { methodId: s.methodId } : {}), ...(s?.price ? { price: s.price } : {}) }
  if (typeof s?.coffee === 'number') return { coffeeId: s.coffee, ...m }
  if (s?.coffee === 'speciality') return { partial: { countries: [] }, ...m }
  return { noname: true, ...m }
}

/**
 * Krótka lista: 4 najczęstsze z ostatnich 2 miesięcy (stała kolejność)
 * + 2 ostatnio używane spoza tej czwórki (np. kilka dni u znajomego),
 * uzupełnione domyślną kolejnością.
 */
export function shortlist<T extends { id?: number }>(items: T[], uses: { id?: number; date: string }[], fallback: (a: T, b: T) => number, top = 4, recent = 2): T[] {
  const since = new Date(Date.now() - 60 * 864e5).toISOString()
  const freq = new Map<number, number>(), last = new Map<number, string>()
  for (const u of uses) {
    if (u.id == null) continue
    if (u.date >= since) freq.set(u.id, (freq.get(u.id) ?? 0) + 1)
    if ((last.get(u.id) ?? '') < u.date) last.set(u.id, u.date)
  }
  const byLast = (a: T, b: T) => (last.get(b.id!) ?? '').localeCompare(last.get(a.id!) ?? '')
  const frequent = items.filter((x) => freq.get(x.id!))
    .sort((a, b) => (freq.get(b.id!) ?? 0) - (freq.get(a.id!) ?? 0) || byLast(a, b)).slice(0, top)
  const rest = items.filter((x) => !frequent.includes(x))
  const recents = rest.filter((x) => last.has(x.id!)).sort(byLast).slice(0, recent)
  const out = [...frequent, ...recents]
  for (const x of [...items].sort(fallback)) { if (out.length >= top + recent) break; if (!out.includes(x)) out.push(x) }
  return out
}

export function useSpots() {
  return useLiveQuery(() => db.spots.orderBy('order').toArray(), []) ?? []
}

export function Start() {
  const [form, setForm] = useState<Drink | null>(null)
  const spots = useSpots()
  const start = new Date(); start.setHours(0, 0, 0, 0)
  const today = useLiveQuery(() => db.drinks.where('date').aboveOrEqual(start.toISOString()).reverse().sortBy('date'), [start.toDateString()]) ?? []
  const yearCount = useLiveQuery(() => db.drinks.where('date').aboveOrEqual(new Date(new Date().getFullYear(), 0, 1).toISOString()).count(), []) ?? 0

  const tap = async (place: Place) => {
    const s = await getSettings()
    setForm({ date: nowIso(), place, methodId: place === 'dom' ? s.defaultMethodId : undefined, grams: s.doseG })
  }
  const quick = async (sp: Spot) => {
    await saveDrink({ date: nowIso(), place: 'inne', spotId: sp.id, ...spotCoffee(sp) })
    toast(`${sp.icon} ${sp.name}: +1 kawa`)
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
          </button>
        ))}
      </div>
      {spots.some((s) => s.quick) && <>
        <h3 className="section">Szybko +1</h3>
        <div className="quick">
          {spots.filter((s) => s.quick).map((s) => (
            <button key={s.id} className="quick-btn" onClick={() => quick(s)}>
              <span>{s.icon}</span><b>{s.name}</b><em>+1</em>
            </button>
          ))}
        </div>
      </>}
      {today.length > 0 && <>
        <h3 className="section">Dzisiaj</h3>
        <DrinkList drinks={today} onEdit={setForm} />
      </>}
      {form && <DrinkForm initial={form} onClose={() => setForm(null)} />}
    </div>
  )
}

/** Opis kawy z wpisu: z katalogu / NONAME / częściowa wiedza */
export function drinkCoffeeLabel(d: Drink, coffee: Coffee | undefined, roasters: Map<number, Roaster>): string | undefined {
  if (coffee) return coffeeTitle(coffee, roasters)
  if (d.noname) return 'NONAME'
  if (d.partial) {
    const p = d.partial
    const what = [p.roasterId ? roasters.get(p.roasterId)?.name : '', p.countries.join(', '), (p.varieties ?? []).join(', '), p.process].filter(Boolean).join(' · ')
    return what ? `Jakaś speciality: ${what}` : 'Jakaś speciality'
  }
  return undefined
}

export function DrinkList({ drinks, onEdit }: { drinks: Drink[]; onEdit: (d: Drink) => void }) {
  const roasters = useRoasterMap()
  const coffees = useLiveQuery(() => db.coffees.toArray(), []) ?? []
  const bags = useLiveQuery(() => db.bags.toArray(), []) ?? []
  const cafes = useLiveQuery(() => db.cafes.toArray(), []) ?? []
  const methods = useLiveQuery(() => db.methods.toArray(), []) ?? []
  const spots = useSpots()
  const cm = new Map(coffees.map((c) => [c.id!, c]))
  const bm = new Map(bags.map((b) => [b.id!, b]))
  return (
    <div className="list">
      {drinks.map((d) => {
        const p = PLACES.find((x) => x.id === d.place) ?? PLACES[2]
        const spot = spots.find((s) => s.id === d.spotId)
        const bag = d.bagId ? bm.get(d.bagId) : undefined
        const coffee = cm.get(d.coffeeId ?? bag?.coffeeId ?? -1)
        const cafe = cafes.find((c) => c.id === d.cafeId)
        const method = methods.find((m) => m.id === d.methodId)
        const where = spot?.name ?? (cafe && `${cafe.name}${cafe.city ? ', ' + cafe.city : ''}`)
        const label = drinkCoffeeLabel(d, coffee, roasters)
        const jr = hasJournal(d.journal) ? `📓${d.journal?.rating ? ' ' + d.journal.rating + '/10' : ''}${d.journal?.best ? ' ⭐' : ''}` : undefined
        const sub = [label ? where : undefined, method?.name, jr, d.note].filter(Boolean).join(' · ')
        return (
          <button key={d.id} className="list-item drink" onClick={() => onEdit(d)}>
            <span className="d-time">{fmtTime(d.date)}</span>
            <span className="d-icon">{spot?.icon ?? p.icon}</span>
            <span className="d-main">
              <span className="d-title">{bag && <BagBadge no={bag.catalogNo} />} {label ?? where ?? p.label}</span>
              {sub && <span className="d-sub">{sub}</span>}
            </span>
          </button>
        )
      })}
    </div>
  )
}

type CoffeeMode = 'noname' | 'katalog' | 'czesciowo'
const modeOf = (d: Drink): CoffeeMode =>
  d.coffeeId ? 'katalog' : d.partial ? 'czesciowo' : d.noname ? 'noname' : d.place === 'kawiarnia' ? 'czesciowo' : 'noname'

export function DrinkForm({ initial, onClose }: { initial: Drink; onClose: () => void }) {
  const [d, setD] = useState<Drink>(initial)
  const set = <K extends keyof Drink>(k: K, v: Drink[K]) => setD((p) => ({ ...p, [k]: v }))
  const methods = useLiveQuery(() => db.methods.orderBy('order').toArray(), []) ?? []
  const bags = useLiveQuery(() => db.bags.toArray(), []) ?? []
  const coffees = useLiveQuery(() => db.coffees.toArray(), []) ?? []
  const cafes = useLiveQuery(() => db.cafes.toArray(), []) ?? []
  const spots = useSpots()
  const cafeUses = useLiveQuery(async () => (await db.drinks.where('place').equals('kawiarnia').toArray()).map((x) => ({ id: x.cafeId, date: x.date })), []) ?? []
  const spotUses = useLiveQuery(async () => (await db.drinks.where('place').equals('inne').toArray()).map((x) => ({ id: x.spotId, date: x.date })), []) ?? []
  const [spotQ, setSpotQ] = useState('')
  const [priceTouched, setPriceTouched] = useState(!!initial.id)
  const cafePrices = useLiveQuery(async () => (await db.drinks.where('place').equals('kawiarnia').toArray())
    .filter((x) => x.price && x.id !== initial.id).map((x) => ({ cafeId: x.cafeId, methodId: x.methodId, price: x.price!, date: x.date })), [initial.id]) ?? []
  // podpowiedź ceny: najczęstsza cena tej metody w tej kawiarni, potem najczęstsza w tej kawiarni (przy remisie najnowsza)
  const suggestedPrice = useMemo(() => {
    if (d.place === 'inne') return spots.find((x) => x.id === d.spotId)?.price
    if (d.place !== 'kawiarnia' || !d.cafeId) return undefined
    const mode = (xs: typeof cafePrices) => {
      if (!xs.length) return undefined
      const m = new Map<number, { n: number; last: string }>()
      for (const x of xs) { const e = m.get(x.price) ?? { n: 0, last: '' }; e.n++; if (x.date > e.last) e.last = x.date; m.set(x.price, e) }
      return [...m.entries()].sort((a, b) => b[1].n - a[1].n || b[1].last.localeCompare(a[1].last))[0][0]
    }
    const here = cafePrices.filter((x) => x.cafeId === d.cafeId)
    return (d.methodId ? mode(here.filter((x) => x.methodId === d.methodId)) : undefined) ?? mode(here)
  }, [cafePrices, d.cafeId, d.methodId, d.place, d.spotId, spots])
  useEffect(() => { if (!priceTouched) setD((p) => ({ ...p, price: suggestedPrice })) }, [suggestedPrice, priceTouched])
  const [moreMethods, setMoreMethods] = useState(false)
  const [jOpen, setJOpen] = useState(hasJournal(initial.journal))
  const [newMethod, setNewMethod] = useState('')
  const placeDrinks = useLiveQuery(() => db.drinks.where('place').equals(initial.place).toArray(), [initial.place]) ?? []
  const roasters = useRoasterMap()
  const [picking, setPicking] = useState(false)
  const [newCafe, setNewCafe] = useState(false)
  const [cafeQ, setCafeQ] = useState('')
  const [mode, setMode] = useState<CoffeeMode>(modeOf(initial))
  const [pRoaster, setPRoaster] = useState('')
  useEffect(() => {
    if (initial.partial?.roasterId) db.roasters.get(initial.partial.roasterId).then((r) => r && setPRoaster(r.name))
  }, [initial.partial?.roasterId])

  const cm = useMemo(() => new Map(coffees.map((c) => [c.id!, c])), [coffees])
  const avail = bags.filter((b) => bagActive(b) || b.id === initial.bagId).sort((a, b) => b.portionsLeft - a.portionsLeft || a.catalogNo - b.catalogNo)
  const bag = bags.find((b) => b.id === d.bagId)
  const place = PLACES.find((p) => p.id === d.place) ?? PLACES[2]
  const cafe = cafes.find((c) => c.id === d.cafeId)
  const spot = spots.find((s) => s.id === d.spotId)

  const [doseG, setDoseG] = useState(12)
  const [defaults, setDefaults] = useState<{ grinder?: string; waterType?: string }>({})
  useEffect(() => { getSettings().then((s) => { setDoseG(s.doseG); setDefaults({ grinder: s.grinder, waterType: s.waterType }) }) }, [])
  // gramy wpisu = dawka w journalu (jedna wartość)
  const withGrams = (p: Drink, g?: number): Drink => ({ ...p, grams: g, journal: p.journal?.dose !== undefined ? { ...p.journal, dose: g } : p.journal })
  const pickSource = (src: 'porcja' | 'paczka') => setD((p) => withGrams({ ...p, source: src }, src === 'porcja' ? bag?.portionG : doseG))
  useEffect(() => {
    if (!bag || d.id) return
    pickSource(bag.portionsLeft > 0 && d.source !== 'paczka' ? 'porcja' : 'paczka')
  }, [bag?.id, doseG]) // eslint-disable-line

  const cafeList = useMemo(() => {
    const q = norm(cafeQ)
    if (q) return cafes.filter((c) => norm(c.name + ' ' + c.city).includes(q)).sort((a, b) => a.name.localeCompare(b.name))
    return shortlist(cafes, cafeUses, (a, b) => a.name.localeCompare(b.name))
  }, [cafes, cafeQ, cafeUses])
  const spotShort = useMemo(() => shortlist(spots, spotUses, (a, b) => a.order - b.order), [spots, spotUses])
  const spotList = useMemo(() => {
    const q = norm(spotQ)
    if (q) return spots.filter((x) => norm(x.name).includes(q))
    const sel = spots.find((x) => x.id === d.spotId)
    return sel && !spotShort.includes(sel) ? [...spotShort, sel] : spotShort
  }, [spots, spotQ, spotShort, d.spotId])

  // Metody: 3 najczęstsze w tym konkretnym miejscu (dom / ta kawiarnia / to miejsce)
  const topMethods = useMemo(() => {
    const here = placeDrinks.filter((x) => x.id !== d.id && (d.place === 'kawiarnia' ? x.cafeId === d.cafeId : d.place === 'inne' ? x.spotId === d.spotId : true))
    const pool = here.some((x) => x.methodId) ? here : placeDrinks
    const cnt = new Map<number, number>()
    for (const x of pool) if (x.methodId) cnt.set(x.methodId, (cnt.get(x.methodId) ?? 0) + 1)
    const ranked = [...methods].sort((a, b) => (cnt.get(b.id!) ?? 0) - (cnt.get(a.id!) ?? 0) || a.order - b.order)
    const top = ranked.slice(0, 3)
    const sel = methods.find((m) => m.id === d.methodId)
    return sel && !top.includes(sel) ? [...top, sel] : top
  }, [placeDrinks, methods, d.place, d.cafeId, d.spotId, d.methodId, d.id])
  const addMethod = async () => {
    const name = newMethod.trim()
    if (!name) return
    const dup = methods.find((m) => norm(m.name) === norm(name))
    const id = dup ? dup.id! : await db.methods.add({ name, order: (methods.at(-1)?.order ?? 0) + 1 })
    set('methodId', id); setNewMethod(''); setMoreMethods(false)
  }

  const chooseSpot = (s: Spot) => {
    setD((p) => ({ ...p, spotId: s.id, noname: undefined, coffeeId: undefined, partial: undefined, ...spotCoffee(s) }))
    setMode(typeof s.coffee === 'number' ? 'katalog' : s.coffee === 'speciality' ? 'czesciowo' : 'noname')
  }
  const spotExact = spots.find((x) => norm(x.name) === norm(spotQ))
  const cafeExact = cafes.some((x) => norm(x.name) === norm(cafeQ))
  const addSpot = async () => {
    const name = spotQ.trim().replace(/\s+/g, ' ')
    if (!name) return
    if (spotExact) { chooseSpot(spotExact); setSpotQ(''); return }
    const last = spots.at(-1)?.order ?? 0
    const id = await db.spots.add({ name, icon: '📍', quick: false, order: last + 1 })
    setSpotQ('')
    setD((p) => ({ ...p, spotId: id, noname: true, coffeeId: undefined, partial: undefined }))
    setMode('noname')
  }

  const save = async () => {
    if (d.place === 'dom' && !d.bagId) { toast('Wybierz paczkę'); return }
    if (d.place === 'kawiarnia' && !d.cafeId) { toast('Wybierz kawiarnię'); return }
    if (d.place !== 'dom' && mode === 'katalog' && !d.coffeeId) { toast('Wybierz kawę z katalogu'); return }
    const rec: Drink = { ...d }
    if (rec.place === 'dom') {
      rec.coffeeId = bag?.coffeeId
      if (!rec.grams && rec.source === 'porcja') rec.grams = bag?.portionG
      const lastT = rec.journal?.steps?.filter((x) => x.t).at(-1)?.t
      if (rec.journal && lastT && !rec.journal.time) rec.journal = { ...rec.journal, time: lastT }
      const poured = stepsWater(rec.journal?.steps)
      if (rec.journal && poured && !rec.journal.water) rec.journal = { ...rec.journal, water: poured }
      delete rec.noname; delete rec.partial; delete rec.spotId; delete rec.cafeId; delete rec.price
    } else {
      delete rec.bagId; delete rec.source; delete rec.grams
      if (!rec.price) delete rec.price
      if (mode !== 'katalog') delete rec.coffeeId
      if (mode !== 'noname') delete rec.noname; else rec.noname = true
      if (mode !== 'czesciowo') delete rec.partial
      else rec.partial = { ...(rec.partial ?? { countries: [] }), roasterId: await roasterIdByName(pRoaster) }
      if (rec.place === 'kawiarnia') delete rec.spotId
      else delete rec.cafeId
    }
    // sam otwarty journal z domyślnym młynkiem/wodą to jeszcze nie wpis
    const onlyDefaults = rec.journal && !hasJournal({ ...rec.journal,
      grinder: rec.journal.grinder === defaults.grinder ? undefined : rec.journal.grinder,
      waterType: rec.journal.waterType === defaults.waterType ? undefined : rec.journal.waterType })
    if (!hasJournal(rec.journal) || onlyDefaults) delete rec.journal
    const savedId = await saveDrink(rec)
    if (savedId && rec.journal?.best) await enforceSingleBest(savedId, rec.coffeeId)
    // Palarnia wypitej kawy trafia sama na listę palarni kawiarni
    let learned = ''
    if (rec.place === 'kawiarnia' && rec.cafeId) {
      const rid = rec.coffeeId ? (await db.coffees.get(rec.coffeeId))?.roasterId : rec.partial?.roasterId
      const c = await db.cafes.get(rec.cafeId)
      if (rid && c && !c.roasterIds.includes(rid)) {
        await db.cafes.update(c.id!, { roasterIds: [...c.roasterIds, rid] })
        learned = (await db.roasters.get(rid))?.name ?? ''
      }
    }
    toast(learned ? `Kawa zapisana · ${learned} dopisana do palarni kawiarni` : d.id ? 'Zapisano zmiany' : `${spot?.icon ?? place.icon} Kawa zapisana`)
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
  const partial = d.partial ?? { countries: [] }

  return (
    <Sheet title={`${place.icon} ${place.label}`} onClose={onClose}
      footer={<div className="row-btns">
        {d.id && <button className="btn danger" onClick={remove}>Usuń</button>}
        <button className="btn primary wide" onClick={save}>{d.id ? 'Zapisz' : 'Zapisz kawę'}</button>
      </div>}>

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
              onChange={(v) => pickSource(v)}
              options={[
                ...(bag.portionsLeft > 0 || d.source === 'porcja' ? [{ value: 'porcja' as const, label: `🧊 Porcja (${bag.portionG} g)` }] : []),
                ...(!bag.packageFinished || d.source === 'paczka' ? [{ value: 'paczka' as const, label: '📦 Z paczki' }] : []),
              ]} />
          </Field>
        )}
        {bag && (
          <Field label="Ile kawy (g)" hint={d.source === 'porcja' ? 'Z magazynu odejmie się 1 porcja; gramy liczą się do statystyk' : undefined}>
            <Stepper value={d.grams ?? 0} onChange={(v) => setD((p) => withGrams(p, v || undefined))} step={0.5} min={0} />
          </Field>
        )}
      </>}

      {d.place === 'kawiarnia' && (
        <Field label="Kawiarnia">
          {cafe ? (
            <button className="list-item boxed" onClick={() => set('cafeId', undefined)}>
              <span><b>{cafe.name}</b> <span className="muted">{cafe.city}</span></span><span className="muted">zmień</span>
            </button>
          ) : <>
            <input className="search" placeholder="Szukaj lub dodaj kawiarnię…" value={cafeQ} onChange={(e) => setCafeQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && cafeList.length === 1) set('cafeId', cafeList[0].id) }} />
            <div className="chips">
              {cafeList.map((c) => <button key={c.id} className="chip" onClick={() => set('cafeId', c.id)}>{c.name}<small> {c.city}</small></button>)}
              {cafeQ.trim() && cafeList.length === 0 && <span className="muted small">Brak takiej kawiarni.</span>}
              <button className="chip add" onClick={() => setNewCafe(true)}>
                {cafeQ.trim() ? (cafeExact ? `+ „${cafeQ.trim()}” w innym mieście` : `+ Dodaj „${cafeQ.trim()}”`) : '+ Nowa kawiarnia'}
              </button>
            </div>
          </>}
        </Field>
      )}

      {d.place === 'inne' && (
        <Field label="Miejsce">
          <input className="search" placeholder={spots.length > spotShort.length ? `Szukaj lub dodaj miejsce… (wszystkich: ${spots.length})` : 'Szukaj lub dodaj miejsce…'}
            value={spotQ} onChange={(e) => setSpotQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { if (spotList.length === 1) { chooseSpot(spotList[0]); setSpotQ('') } else addSpot() } }} />
          <div className="chips">
            {spotList.map((s) => (
              <button key={s.id} className={'chip' + (s.id === d.spotId ? ' on' : '')} onClick={() => { chooseSpot(s); setSpotQ('') }}>{s.icon} {s.name}</button>
            ))}
            {spotQ.trim() && !spotExact && <button className="chip add" onClick={addSpot}>+ Dodaj „{spotQ.trim()}”</button>}
          </div>
          {!spotQ.trim() && <span className="field-hint">Nowe miejsce: wpisz nazwę, np. „U Tomka”. Jeśli już istnieje, podpowie się.</span>}
        </Field>
      )}

      {(d.place === 'kawiarnia' || d.place === 'inne') && <>
        <Field label="Kawa">
          <div className="seg">
            {([['noname', 'NONAME'], ['czesciowo', 'Jakaś speciality'], ['katalog', 'Z katalogu']] as const).map(([m, l]) => (
              <button key={m} className={mode === m ? 'on' : ''} onClick={() => { setMode(m); if (m === 'katalog' && !d.coffeeId) setPicking(true) }}>{l}</button>
            ))}
          </div>
        </Field>
        {mode === 'katalog' && (
          <button className="list-item boxed" onClick={() => setPicking(true)}>
            {pickedCoffee ? <CoffeeLine c={pickedCoffee} roasters={roasters} /> : <span className="muted">Wybierz z katalogu…</span>}
          </button>
        )}
        {mode === 'czesciowo' && (
          <div className="box">
            <div className="muted small">Opcjonalnie: wpisz, co pamiętasz (liczy się do statystyk palarni, krajów, odmian i obróbek). Możesz zostawić puste.</div>
            <Field label="Palarnia">
              <SuggestInput value={pRoaster} onChange={setPRoaster} suggestions={[...roasters.values()].map((r) => r.name)} />
            </Field>
            <Field label="Kraj">
              <MultiInput value={partial.countries} onChange={(v) => set('partial', { ...partial, countries: v })} suggestions={COUNTRIES} placeholder="np. Brazylia" />
            </Field>
            <Field label="Odmiana">
              <MultiInput value={partial.varieties ?? []} onChange={(v) => set('partial', { ...partial, varieties: v })} suggestions={VARIETIES} placeholder="np. Gesha" />
            </Field>
            <Field label="Obróbka">
              <SuggestInput value={partial.process ?? ''} onChange={(v) => set('partial', { ...partial, process: v || undefined })} suggestions={PROCESSES} />
            </Field>
          </div>
        )}
      </>}

      {(d.place === 'dom' || d.place === 'kawiarnia' || d.place === 'inne') && (
        <Field label={d.place === 'inne' ? 'Metoda (opcjonalnie)' : 'Metoda'}>
          <div className="chips">
            {(moreMethods ? methods : topMethods).map((m) => (
              <button key={m.id} type="button" className={'chip' + (m.id === d.methodId ? ' on' : '')}
                onClick={() => { set('methodId', m.id === d.methodId ? undefined : m.id); setMoreMethods(false) }}>{m.name}</button>
            ))}
            {methods.length > topMethods.length && !moreMethods && <button type="button" className="chip add" onClick={() => setMoreMethods(true)}>+ więcej</button>}
            {moreMethods && <button type="button" className="chip add" onClick={() => setMoreMethods(false)}>zwiń</button>}
          </div>
          {moreMethods && (
            <div className="row-btns">
              <input placeholder="Nowa metoda, np. Origami" value={newMethod} onChange={(e) => setNewMethod(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addMethod()} />
              <button type="button" className="btn" onClick={addMethod}>Dodaj</button>
            </div>
          )}
        </Field>
      )}

      {d.place !== 'dom' && (
        <Field label="Cena (zł, opcjonalnie)" hint={!priceTouched && suggestedPrice ? (d.place === 'inne' ? 'Cena tego miejsca – możesz zmienić' : 'Podpowiedź z poprzednich wizyt – możesz zmienić') : undefined}>
          <input inputMode="decimal" value={d.price ?? ''} placeholder="np. 18"
            onChange={(e) => { setPriceTouched(true); const v = e.target.value.replace(',', '.').trim(); setD((p) => ({ ...p, price: v ? Number(v) : undefined })) }} />
        </Field>
      )}

      <button type="button" className={'btn journal-toggle' + (jOpen ? ' open' : '')} onClick={() => {
        if (!jOpen && !hasJournal(d.journal)) set('journal', {
          ...(d.place === 'dom' ? { grinder: defaults.grinder || undefined, waterType: defaults.waterType || undefined } : {}),
          ...d.journal, ...(d.place === 'dom' && bag && !d.journal?.dose ? { dose: d.grams } : {}),
        })
        setJOpen(!jOpen)
      }}>
        📓 Journal {hasJournal(d.journal) ? '· uzupełniony' : '(przepis i smak)'} <span className="grow" /> {jOpen ? '▲' : '▼'}
      </button>
      {jOpen && (
        <JournalSection value={d.journal ?? {}} drinkId={d.id} methodId={d.methodId} methodName={methods.find((m) => m.id === d.methodId)?.name}
          onChange={(j) => setD((p) => ({ ...p, journal: j, grams: p.place === 'dom' && j.dose ? j.dose : p.grams }))}
          coffeeId={d.place === 'dom' ? bag?.coffeeId : mode === 'katalog' ? d.coffeeId : undefined} />
      )}

      <Field label="Kiedy">
        <DateTime value={d.date} onChange={(v) => set('date', v)} />
      </Field>
      <Field label="Notatka (opcjonalnie)">
        <input value={d.note ?? ''} onChange={(e) => set('note', e.target.value || undefined)} />
      </Field>
      {bag && d.place === 'dom' && <p className="muted small">Odejmie z magazynu {fmtNo(bag.catalogNo)}: {d.source === 'porcja' ? `1 porcję (${bag.portionG} g)` : `${d.grams ?? 0} g`}.</p>}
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
    const dup = (await db.cafes.toArray()).find((x) => x.id !== initial?.id && norm(x.name) === norm(name) && norm(x.city) === norm(city))
    if (dup) { toast(`Kawiarnia „${dup.name}”${dup.city ? ' (' + dup.city + ')' : ''} już istnieje`); return }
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
