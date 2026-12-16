import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  db, type Coffee, type Bag, type RoastProfile, COUNTRIES, VARIETIES, PROCESSES, nextCatalogNo, nowIso, fmtNo,
  getSettings, coffeeType,
} from './db'
import { Sheet, Field, Chips, MultiInput, SuggestInput, CoffeeLine, useRoasters, useRoasterMap, resizeImage, toast, norm, PhotoCropper } from './ui'

const emptyCoffee = (): Coffee => ({
  name: '', countries: [], regions: [], details: '', varieties: [], isBlend: false, process: '', altitude: '',
  roast: '', packageNotes: '', createdAt: nowIso(),
})

export async function roasterIdByName(name: string): Promise<number | undefined> {
  const n = name.trim()
  if (!n) return undefined
  const all = await db.roasters.toArray()
  const found = all.find((r) => norm(r.name) === norm(n))
  return found ? found.id : db.roasters.add({ name: n })
}

// ───────── Formularz KAWY ─────────

export function CoffeeForm({ initial, title, onClose, onSaved }: {
  initial?: Partial<Coffee>; title?: string; onClose: () => void; onSaved?: (id: number) => void
}) {
  const [c, setC] = useState<Coffee>({ ...emptyCoffee(), ...initial })
  const roasters = useRoasters()
  const [roasterName, setRoasterName] = useState('')
  useEffect(() => {
    if (initial?.roasterId) db.roasters.get(initial.roasterId).then((r) => r && setRoasterName(r.name))
  }, [initial?.roasterId])
  const allCoffees = useLiveQuery(() => db.coffees.toArray(), []) ?? []
  const regions = useMemo(() => [...new Set(allCoffees.flatMap((x) => x.regions))], [allCoffees])
  const processes = useMemo(() => [...new Set([...PROCESSES, ...allCoffees.map((x) => x.process).filter(Boolean)])], [allCoffees])
  const varieties = useMemo(() => [...new Set([...VARIETIES, ...allCoffees.flatMap((x) => x.varieties)])], [allCoffees])
  const countries = useMemo(() => [...new Set([...COUNTRIES, ...allCoffees.flatMap((x) => x.countries)])], [allCoffees])
  const set = <K extends keyof Coffee>(k: K, v: Coffee[K]) => setC((p) => ({ ...p, [k]: v }))

  const save = async () => {
    if (!c.name.trim()) { toast('Podaj nazwę kawy'); return }
    const roasterId = await roasterIdByName(roasterName)
    const rec = { ...c, name: c.name.trim(), roasterId }
    if (!rec.id) delete rec.id
    const id = rec.id ? (await db.coffees.put(rec), rec.id) : await db.coffees.add(rec)
    toast('Zapisano kawę')
    onSaved?.(id)
    onClose()
  }

  const [cropSrc, setCropSrc] = useState<string | null>(null)
  const onPhoto = async (f?: File) => { if (f) setCropSrc(await resizeImage(f, 1800)) }

  return (
    <Sheet title={title ?? (c.id ? 'Edytuj kawę' : 'Nowa kawa')} onClose={onClose}
      footer={<button className="btn primary wide" onClick={save}>Zapisz kawę</button>}>
      {cropSrc && <PhotoCropper src={cropSrc} onCancel={() => setCropSrc(null)} onDone={(u) => { set('photo', u); setCropSrc(null) }} />}
      {!cropSrc && <div className="photo-pick">
        {c.photo ? <img src={c.photo} alt="" /> : <div className="ph big">📷</div>}
        <div className="col">
          <label className="btn small">
            {c.photo ? 'Zmień zdjęcie' : 'Dodaj zdjęcie opakowania'}
            <input type="file" accept="image/*" hidden onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = '' }} />
          </label>
          {c.photo && <button className="btn small ghost" onClick={() => setCropSrc(c.photo!)}>✂️ Kadruj / obróć</button>}
          {c.photo && <button className="btn small ghost" onClick={() => set('photo', undefined)}>Usuń zdjęcie</button>}
        </div>
      </div>}
      <Field label="Palarnia">
        <SuggestInput value={roasterName} onChange={setRoasterName} suggestions={roasters.map((r) => r.name)} placeholder="np. Coffee Proficiency" />
      </Field>
      <Field label="Nazwa kawy *">
        <input value={c.name} onChange={(e) => set('name', e.target.value)} placeholder="np. Ethiopia Guji Hambela" />
      </Field>
      <Field label="Kraj" hint="Możesz dodać kilka (blendy)">
        <MultiInput value={c.countries} onChange={(v) => set('countries', v)} suggestions={countries} placeholder="Wpisz i Enter" />
      </Field>
      <Field label="Region">
        <MultiInput value={c.regions} onChange={(v) => set('regions', v)} suggestions={regions} placeholder="np. Guji, Huila" />
      </Field>
      <Field label="Odmiana botaniczna" hint="Jedna, kilka albo BLEND. Możesz wpisać dowolną">
        <MultiInput value={c.varieties} onChange={(v) => set('varieties', v)} suggestions={varieties} placeholder="np. Gesha"
          extra={<button type="button" className={'chip small' + (c.isBlend ? ' on' : '')} onClick={() => set('isBlend', !c.isBlend)}>BLEND</button>} />
      </Field>
      {coffeeType(c) && <div className="type-hint">Typ: <b>{coffeeType(c)}</b></div>}
      <Field label="Obróbka" hint="Wybierz z podpowiedzi albo wpisz dowolną własną">
        <SuggestInput value={c.process} onChange={(v) => set('process', v)} suggestions={processes} placeholder="np. Natural" />
      </Field>
      <div className="row2">
        <Field label="Wysokość (m n.p.m.)">
          <input value={c.altitude} onChange={(e) => set('altitude', e.target.value)} placeholder="np. 1900–2200" inputMode="numeric" />
        </Field>
        <Field label="Palenie">
          <select value={c.roast} onChange={(e) => set('roast', e.target.value as RoastProfile)}>
            <option value="">—</option><option value="filtr">Filtr</option><option value="espresso">Espresso</option><option value="omni">Omni</option>
          </select>
        </Field>
      </div>
      <Field label="Noty z opakowania">
        <input value={c.packageNotes} onChange={(e) => set('packageNotes', e.target.value)} placeholder="np. jaśmin, brzoskwinia, bergamotka" />
      </Field>
      <Field label="Szczegóły" hint="Plantator, farma, stacja, zbiór, lot…">
        <textarea rows={3} value={c.details} onChange={(e) => set('details', e.target.value)} />
      </Field>
    </Sheet>
  )
}

// ───────── Wybór KAWY z katalogu ─────────

export function CoffeePicker({ onPick, onClose, priorityRoasterIds = [], title = 'Wybierz kawę' }: {
  onPick: (id: number) => void; onClose: () => void; priorityRoasterIds?: number[]; title?: string
}) {
  const coffees = useLiveQuery(() => db.coffees.toArray(), []) ?? []
  const roasters = useRoasterMap()
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    const f = coffees.filter((c) => {
      if (!s) return true
      const hay = [c.name, roasters.get(c.roasterId!)?.name, ...c.countries, ...c.regions, c.process, ...c.varieties].join(' ').toLowerCase()
      return s.split(/\s+/).every((w) => hay.includes(w))
    })
    const pri = (c: Coffee) => (c.roasterId && priorityRoasterIds.includes(c.roasterId) ? 0 : 1)
    return f.sort((a, b) => pri(a) - pri(b) || a.name.localeCompare(b.name))
  }, [coffees, q, roasters, priorityRoasterIds])

  if (adding) return <CoffeeForm onClose={() => setAdding(false)} onSaved={(id) => { onPick(id); onClose() }} />

  return (
    <Sheet title={title} onClose={onClose}
      footer={<button className="btn wide" onClick={() => setAdding(true)}>+ Nowa kawa (dodaj do katalogu)</button>}>
      <input className="search" autoFocus placeholder="Szukaj: palarnia, nazwa, kraj, odmiana…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="list">
        {list.map((c) => (
          <button key={c.id} className="list-item" onClick={() => { onPick(c.id!); onClose() }}>
            <CoffeeLine c={c} roasters={roasters} />
            {c.roasterId && priorityRoasterIds.includes(c.roasterId) && <span className="pill">w tej kawiarni</span>}
          </button>
        ))}
        {list.length === 0 && <div className="empty">Brak kaw. Dodaj nową poniżej.</div>}
      </div>
    </Sheet>
  )
}

// ───────── Formularz PACZKI ─────────

export function BagForm({ initial, coffeeId: presetCoffee, onClose }: { initial?: Bag; coffeeId?: number; onClose: () => void }) {
  const editing = !!initial
  const [coffeeId, setCoffeeId] = useState<number | undefined>(initial?.coffeeId ?? presetCoffee)
  const [no, setNo] = useState<number>(initial?.catalogNo ?? 0)
  const [weight, setWeight] = useState(initial?.weightG ?? 250)
  const [price, setPrice] = useState<string>(initial?.price != null ? String(initial.price) : '')
  const [roastDate, setRoastDate] = useState(initial?.roastDate ?? '')
  const [state, setState] = useState(false)
  const [portions, setPortions] = useState(initial?.portionsLeft ?? 0)
  const [remaining, setRemaining] = useState<number | undefined>(initial?.remainingG)
  const [pkgDone, setPkgDone] = useState(initial?.packageFinished ?? false)
  const [portionG, setPortionG] = useState(initial?.portionG ?? 12)
  const [picking, setPicking] = useState(false)
  const coffee = useLiveQuery(() => (coffeeId ? db.coffees.get(coffeeId) : undefined), [coffeeId])
  const roasters = useRoasterMap()

  useEffect(() => {
    if (!editing) {
      nextCatalogNo().then(setNo)
      getSettings().then((s) => setPortionG(s.portionG))
    }
  }, [editing])

  const save = async () => {
    if (!coffeeId) { toast('Wybierz kawę'); return }
    const clash = await db.bags.where('catalogNo').equals(no).first()
    if (clash && clash.id !== initial?.id) { toast(`Numer ${fmtNo(no)} jest już zajęty`); return }
    const rec: Bag = {
      ...(initial ?? { createdAt: nowIso(), packageFinished: false, portionsLeft: 0, portionG }),
      coffeeId, catalogNo: no, weightG: weight,
      price: price ? Number(price.replace(',', '.')) : undefined,
      roastDate: roastDate || undefined,
      remainingG: remaining ?? (initial ? initial.remainingG : weight),
      portionsLeft: portions,
      packageFinished: pkgDone,
      portionG,
    }
    if (initial?.id) await db.bags.put(rec)
    else await db.bags.add(rec)
    toast(editing ? 'Zapisano paczkę' : `Dodano paczkę ${fmtNo(no)}`)
    onClose()
  }

  if (picking) return <CoffeePicker onClose={() => setPicking(false)} onPick={setCoffeeId} />

  return (
    <Sheet title={editing ? `Edytuj paczkę ${fmtNo(no)}` : 'Nowa paczka'} onClose={onClose}
      footer={<button className="btn primary wide" onClick={save}>Zapisz paczkę</button>}>
      <Field label="Kawa">
        <button className="list-item boxed" onClick={() => setPicking(true)}>
          {coffee ? <CoffeeLine c={coffee} roasters={roasters} /> : <span className="muted">Wybierz z katalogu lub dodaj nową…</span>}
        </button>
      </Field>
      <div className="row2">
        <Field label="Nr katalogowy" hint="Nadawany automatycznie">
          <input type="number" value={no} onChange={(e) => setNo(Number(e.target.value))} />
        </Field>
        <Field label="Wielkość (g)">
          <input type="number" inputMode="numeric" value={weight} onChange={(e) => setWeight(Number(e.target.value))} />
        </Field>
      </div>
      <div className="row2">
        <Field label="Cena (zł)">
          <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="np. 79" />
        </Field>
        <Field label="Data palenia">
          <input type="date" value={roastDate} onChange={(e) => setRoastDate(e.target.value)} />
        </Field>
      </div>
      {!editing && !state && (
        <button className="btn ghost small" onClick={() => setState(true)}>Stan początkowy (dla kaw, które już masz)…</button>
      )}
      {(editing || state) && (
        <div className="box">
          <div className="box-title">Stan magazynu</div>
          <div className="row2">
            <Field label="Porcje">
              <input type="number" value={portions} onChange={(e) => setPortions(Number(e.target.value))} />
            </Field>
            <Field label="Porcja (g)">
              <input type="number" value={portionG} onChange={(e) => setPortionG(Number(e.target.value))} />
            </Field>
          </div>
          <Field label="Gramy w paczce">
            <input type="number" value={remaining ?? weight} onChange={(e) => setRemaining(Number(e.target.value))} />
          </Field>
          <Chips options={[{ value: 0, label: '📦 Paczka jest' }, { value: 1, label: 'Paczka skończona' }]} value={pkgDone ? 1 : 0}
            onChange={(v) => { setPkgDone(v === 1); if (v === 1) setRemaining(0) }} />
        </div>
      )}
    </Sheet>
  )
}
