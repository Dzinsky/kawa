import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, PLACES, BLEND, fmtNo, hasJournal, bagActive } from '../db'
import { Chips, Empty, useRoasterMap } from '../ui'
import { CoffeeDetail } from './Katalog'

type Row = { label: string; n: number; id?: number }
const count = (items: string[]): Row[] => {
  const m = new Map<string, number>()
  for (const i of items) m.set(i, (m.get(i) ?? 0) + 1)
  return [...m.entries()].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n)
}

function Bars({ title, rows, total, limit = 8, note, stacked, onPick }: { title: string; rows: Row[]; total?: number; limit?: number; note?: string; stacked?: boolean; onPick?: (id: number) => void }) {
  const [all, setAll] = useState(false)
  if (!rows.length) return null
  const max = rows[0].n
  const shown = all ? rows : rows.slice(0, limit)
  return (
    <div className="card">
      <h3>{title}</h3>
      {note && <p className="muted small">{note}</p>}
      {shown.map((r) => (
        <div key={r.label} className={'bar' + (stacked ? ' stacked' : '') + (onPick && r.id ? ' pick' : '')} onClick={onPick && r.id ? () => onPick(r.id!) : undefined}>
          <span className="bar-label">{r.label}</span>
          <span className="bar-track"><span className="bar-fill" style={{ width: `${(r.n / max) * 100}%` }} /></span>
          <span className="bar-n">{r.n}{total ? <small> {Math.round((r.n / total) * 100)}%</small> : null}</span>
        </div>
      ))}
      {rows.length > limit && <button className="btn ghost small" onClick={() => setAll(!all)}>{all ? 'Zwiń' : `Pokaż wszystkie (${rows.length})`}</button>}
    </div>
  )
}

const WEEKDAYS = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd']
const MONTHS = ['Sty', 'Lut', 'Mar', 'Kwi', 'Maj', 'Cze', 'Lip', 'Sie', 'Wrz', 'Paź', 'Lis', 'Gru']
const DAY = 864e5
const dayStart = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime() }
const zl = (v: number) => (v >= 100 || Number.isInteger(v) ? Math.round(v) : v.toFixed(2).replace('.', ',')) + ' zł'

export function Statystyki() {
  const nowY = new Date().getFullYear()
  const [year, setYear] = useState<number | 0>(nowY)
  const [month, setMonth] = useState<number>(-1) // -1 = cały rok
  const [openCoffee, setOpenCoffee] = useState<number | null>(null)
  const drinksAll = useLiveQuery(() => db.drinks.toArray(), []) ?? []
  const coffees = useLiveQuery(() => db.coffees.toArray(), []) ?? []
  const bagsAll = useLiveQuery(() => db.bags.toArray(), []) ?? []
  const cafes = useLiveQuery(() => db.cafes.toArray(), []) ?? []
  const methods = useLiveQuery(() => db.methods.toArray(), []) ?? []
  const stock = useLiveQuery(() => db.stock.toArray(), []) ?? []
  const spots = useLiveQuery(() => db.spots.toArray(), []) ?? []
  const roasters = useRoasterMap()

  const years = useMemo(() => [...new Set([nowY, ...drinksAll.map((d) => new Date(d.date).getFullYear())])].sort((a, b) => b - a), [drinksAll, nowY])
  // Okres: rok, miesiąc w roku albo od początku
  const pStart = year ? new Date(year, month < 0 ? 0 : month, 1).getTime() : -Infinity
  const pEnd = year ? (month < 0 ? new Date(year + 1, 0, 1) : new Date(year, month + 1, 1)).getTime() : Infinity
  const inYear = (iso: string) => { const t = new Date(iso).getTime(); return t >= pStart && t < pEnd }

  const s = useMemo(() => {
    const drinks = drinksAll.filter((d) => inYear(d.date))
    const cm = new Map(coffees.map((c) => [c.id!, c]))
    const bm = new Map(bagsAll.map((b) => [b.id!, b]))
    const withCoffee = drinks.map((d) => cm.get(d.coffeeId ?? bm.get(d.bagId ?? -1)?.coffeeId ?? -1)).filter(Boolean) as typeof coffees
    const placeName = (d: typeof drinks[number]) => {
      if (d.place !== 'inne') { const p = PLACES.find((x) => x.id === d.place)!; return `${p.icon} ${p.label}` }
      const sp = spots.find((x) => x.id === d.spotId)
      return sp ? `${sp.icon} ${sp.name}` : '📍 Inne (bez miejsca)'
    }
    const byPlace = count(drinks.map(placeName))
    const byMain = PLACES.map((p) => ({ label: `${p.icon} ${p.label}`, n: drinks.filter((d) => d.place === p.id).length })).filter((r) => r.n).sort((a, b) => b.n - a.n)
    const kind = count(drinks.map((d) => {
      const c = cm.get(d.coffeeId ?? bm.get(d.bagId ?? -1)?.coffeeId ?? -1)
      if (c) return '✨ Speciality (znana kawa)'
      if (d.partial) return '🤔 Jakaś speciality'
      if (d.noname) return '🥤 NONAME'
      return '🥤 NONAME'
    }))
    const homeGrams = drinks.filter((d) => d.place === 'dom').reduce((a, d) => a + (d.grams || (d.source === 'porcja' ? bm.get(d.bagId ?? -1)?.portionG ?? 0 : 0)), 0)
    const treats = stock.filter((e) => e.type === 'treat' && inYear(e.date))
    const bagsYear = bagsAll.filter((b) => inYear(b.createdAt))
    const days = new Map<string, number>()
    for (const d of drinks) { const k = new Date(d.date).toDateString(); days.set(k, (days.get(k) ?? 0) + 1) }
    // zakres dni okresu: od początku okresu (nie wcześniej niż pierwsza zapisana kawa) do dziś
    const firstEver = drinksAll.length ? dayStart(Math.min(...drinksAll.map((d) => new Date(d.date).getTime()))) : dayStart(Date.now())
    const today = dayStart(Date.now())
    const rFrom = Math.max(dayStart(Math.max(pStart, firstEver)), firstEver)
    const rTo = Math.min(today, pEnd === Infinity ? today : dayStart(pEnd - 1))
    const periodDays = rTo >= rFrom ? Math.round((rTo - rFrom) / DAY) + 1 : 0
    let noCoffeeDays = 0
    for (let t = rFrom; t <= rTo; t = dayStart(t + DAY * 1.5)) if (!days.has(new Date(t).toDateString())) noCoffeeDays++

    // stan magazynu dzień po dniu: odtwarzany wstecz od obecnego stanu
    const bagNow = (b: typeof bagsAll[number]) => (bagActive(b) ? (b.packageFinished ? 0 : b.remainingG) + b.portionsLeft * b.portionG : 0)
    const evDelta = (e: typeof stock[number]) => (e.grams ?? 0) + (e.portions ?? 0) * (bm.get(e.bagId)?.portionG ?? 0)
    const sStart = Math.max(rFrom, bagsAll.length ? dayStart(Math.min(...bagsAll.map((b) => new Date(b.createdAt).getTime()))) : Infinity)
    const levels: number[] = []
    for (let t = sStart; t <= rTo; t = dayStart(t + DAY * 1.5)) {
      const end = t + DAY
      let g = 0
      for (const b of bagsAll) {
        if (new Date(b.createdAt).getTime() >= end) continue
        let v = bagNow(b)
        for (const e of stock) if (e.bagId === b.id && new Date(e.date).getTime() >= end) v -= evDelta(e)
        g += Math.max(0, v)
      }
      levels.push(g)
    }
    const stockLv = levels.length ? { min: Math.min(...levels), max: Math.max(...levels), avg: levels.reduce((a, b) => a + b, 0) / levels.length } : null

    // wydatki: w domu liczymy wypite ziarno (cena paczki / gramy × gramy w kawie)
    const homeDrinks = drinks.filter((d) => d.place === 'dom' && d.bagId)
    let homeSpent = 0, homePriced = 0
    for (const d of homeDrinks) {
      const b = bm.get(d.bagId!)
      if (!b?.price || !b.weightG) continue
      const g = d.grams || (d.source === 'porcja' ? b.portionG : 0)
      if (!g) continue
      homeSpent += (b.price / b.weightG) * g; homePriced++
    }
    const record = [...days.entries()].sort((a, b) => b[1] - a[1])[0]
    const hours = Array.from({ length: 24 }, (_, h) => drinks.filter((d) => new Date(d.date).getHours() === h).length)
    const wdays = Array.from({ length: 7 }, (_, i) => drinks.filter((d) => (new Date(d.date).getDay() + 6) % 7 === i).length)
    const cafeDrinks = drinks.filter((d) => d.place === 'kawiarnia')
    // na mieście: kawiarnie + płatne kawy w zapisanych miejscach (np. Po Bandzie)
    const outPriced = drinks.filter((d) => d.place !== 'dom' && d.price)
    const cafeSpent = outPriced.reduce((a, d) => a + (d.price ?? 0), 0)
    const cafePriced = outPriced.length
    const cafeUnpriced = cafeDrinks.filter((d) => !d.price).length
    const cafeRows = count(cafeDrinks.map((d) => { const c = cafes.find((x) => x.id === d.cafeId); return c ? `${c.name}${c.city ? ' · ' + c.city : ''}` : '?' }))
    const cities = count(cafeDrinks.map((d) => cafes.find((x) => x.id === d.cafeId)?.city || '?'))
    const firstHours = [...days.keys()].map((k) => Math.min(...drinks.filter((d) => new Date(d.date).toDateString() === k).map((d) => { const x = new Date(d.date); return x.getHours() * 60 + x.getMinutes() })))
    const avgFirst = firstHours.length ? Math.round(firstHours.reduce((a, b) => a + b, 0) / firstHours.length) : null
    const lastHours = [...days.keys()].map((k) => Math.max(...drinks.filter((d) => new Date(d.date).toDateString() === k).map((d) => { const x = new Date(d.date); return x.getHours() * 60 + x.getMinutes() })))
    const avgLast = lastHours.length ? Math.round(lastHours.reduce((a, b) => a + b, 0) / lastHours.length) : null
    return {
      drinks, total: drinks.length, byPlace, byMain, kind, homeGrams, treats, bagsYear, record, hours, wdays,
      periodDays, noCoffeeDays, stockLv, homeSpent, homePriced, homeCount: homeDrinks.length, cafeUnpriced, avgLast,
      daysWith: days.size, withCoffee,
      countries: count([...withCoffee.flatMap((c) => c.countries), ...drinks.flatMap((d) => d.partial?.countries ?? [])]),
      processes: count([...withCoffee.map((c) => c.process), ...drinks.map((d) => d.partial?.process)].filter(Boolean) as string[]),
      varieties: count([...withCoffee.flatMap((c) => [...c.varieties, ...(c.isBlend ? [BLEND] : [])]), ...drinks.flatMap((d) => d.partial?.varieties ?? [])]),
      roastersR: count([...withCoffee.map((c) => c.roasterId), ...drinks.map((d) => d.partial?.roasterId)].map((id) => roasters.get(id ?? -1)?.name).filter(Boolean) as string[]),
      topRated: (() => {
        const g = new Map<string, number[]>()
        const ids = new Map<string, number>()
        for (const d of drinks) {
          const r = d.journal?.rating
          const c = cm.get(d.coffeeId ?? bm.get(d.bagId ?? -1)?.coffeeId ?? -1)
          if (!r || !c) continue
          const rn = roasters.get(c.roasterId ?? -1)?.name
          const k = rn ? `${c.name} · ${rn}` : c.name
          g.set(k, [...(g.get(k) ?? []), r]); ids.set(k, c.id!)
        }
        return [...g.entries()].map(([label, rs]) => ({ label, id: ids.get(label), avg: rs.reduce((a, b) => a + b, 0) / rs.length, n: rs.length }))
          .sort((a, b) => b.avg - a.avg || b.n - a.n).slice(0, 10)
      })(),
      journalCount: drinks.filter((d) => hasJournal(d.journal)).length,
      coffeesR: (() => {
        const m = new Map<number, Row>()
        for (const c of withCoffee) {
          const r = roasters.get(c.roasterId ?? -1)?.name
          const row = m.get(c.id!) ?? { label: r ? `${c.name} · ${r}` : c.name, n: 0, id: c.id }
          row.n++; m.set(c.id!, row)
        }
        return [...m.values()].sort((a, b) => b.n - a.n)
      })(),
      methodsR: count(drinks.map((d) => methods.find((m) => m.id === d.methodId)?.name).filter(Boolean) as string[]),
      cafeRows, cities, avgFirst, cafeSpent, cafePriced,
      treatTop: count(treats.map((e) => { const b = bm.get(e.bagId); return b ? `${fmtNo(b.catalogNo)} ${cm.get(b.coffeeId)?.name ?? ''}` : '?' })),
    }
  }, [drinksAll, coffees, bagsAll, cafes, methods, stock, roasters, spots, year, month]) // eslint-disable-line

  const maxH = Math.max(1, ...s.hours), maxW = Math.max(1, ...s.wdays)
  const fmtMin = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`

  return (
    <div className="screen">
      <Chips value={year} onChange={(y) => { setYear(y); if (!y) setMonth(-1) }} options={[...years.map((y) => ({ value: y, label: String(y) })), { value: 0, label: 'Od początku' }]} />
      {year !== 0 && <div className="hscroll"><Chips value={month} onChange={setMonth} options={[{ value: -1, label: 'Cały rok' }, ...MONTHS.map((m, i) => ({ value: i, label: m }))]} /></div>}
      {s.total === 0 ? <Empty>Brak kaw w tym okresie.</Empty> : <>
        <div className="kpis">
          <div className="kpi"><b>{s.total}</b><span>wypitych kaw</span></div>
          <div className="kpi"><b>{s.periodDays ? (s.total / s.periodDays).toFixed(1) : 0}</b><span>średnio dziennie</span></div>
          <div className="kpi"><b>{s.noCoffeeDays}</b><span>{s.noCoffeeDays === 1 ? 'dzień' : 'dni'} bez kawy{s.periodDays ? ` (z ${s.periodDays})` : ''}</span></div>
          <div className="kpi"><b>{s.record?.[1] ?? 0}</b><span>rekord jednego dnia{s.record ? ` (${new Date(s.record[0]).toLocaleDateString('pl-PL')})` : ''}</span></div>
          <div className="kpi"><b>{s.avgFirst != null ? fmtMin(s.avgFirst) : '—'}</b><span>średnio pierwsza kawa</span></div>
          <div className="kpi"><b>{s.avgLast != null ? fmtMin(s.avgLast) : '—'}</b><span>średnio ostatnia kawa</span></div>
          <div className="kpi"><b>{s.homeGrams >= 1000 ? (s.homeGrams / 1000).toFixed(2) + ' kg' : Math.round(s.homeGrams) + ' g'}</b><span>zużytego ziarna w domu</span></div>
          <div className="kpi"><b>{s.bagsYear.length}</b><span>kupionych paczek</span></div>
          <div className="kpi"><b>{s.journalCount}</b><span>wpisów w journalu 📓</span></div>
        </div>

        {s.stockLv && (
          <div className="card">
            <h3>📦 Stan kawy w magazynie</h3>
            <div className="kpis three">
              <div className="kpi"><b>{Math.round(s.stockLv.max)} g</b><span>maksymalnie</span></div>
              <div className="kpi"><b>{Math.round(s.stockLv.avg)} g</b><span>średnio</span></div>
              <div className="kpi"><b>{Math.round(s.stockLv.min)} g</b><span>minimalnie</span></div>
            </div>
            <p className="muted small">Stan na koniec każdego dnia: ziarno w paczkach + porcje.</p>
          </div>
        )}

        {(s.cafePriced > 0 || s.homePriced > 0) && (
          <div className="card">
            <h3>💸 Wydatki na kawę: miasto vs dom</h3>
            {(() => {
              const mx = Math.max(s.cafeSpent, s.homeSpent, 1)
              const rows = [
                { l: '☕ Na mieście', v: s.cafeSpent, n: s.cafePriced },
                { l: '🏠 W domu', v: s.homeSpent, n: s.homePriced },
              ]
              return rows.map((r) => (
                <div key={r.l} className="bar stacked">
                  <span className="bar-label">{r.l} · {r.n ? `śr. ${zl(r.v / r.n)} za kawę` : 'brak cen'}</span>
                  <span className="bar-track"><span className="bar-fill" style={{ width: `${(r.v / mx) * 100}%` }} /></span>
                  <span className="bar-n">{zl(r.v)}</span>
                </div>
              ))
            })()}
            <p className="muted small">W domu liczy się wypite ziarno, nie zakup: cena paczki ÷ gramy × gramy w kawie.
              {(s.cafeUnpriced > 0 || s.homeCount > s.homePriced) && ` Bez ceny: ${s.cafeUnpriced} w kawiarniach, ${s.homeCount - s.homePriced} w domu (paczka bez ceny).`}</p>
          </div>
        )}

        <Bars title="Gdzie" rows={s.byMain} total={s.total} />
        <Bars title="Miejsca" rows={s.byPlace} total={s.total} note="Dom, kawiarnie i każde zapisane miejsce osobno." />
        <Bars title="Jaka kawa" rows={s.kind} total={s.total} />
        <Bars title="Metody" rows={s.methodsR} total={s.total} />
        <Bars title="Kraje" rows={s.countries} note="Kawy z kilku krajów liczą się do każdego z nich. Wliczone też „jakaś speciality”, jeśli wpisałeś kraj." />
        <Bars title="Obróbka" rows={s.processes} />
        <Bars title="Odmiany" rows={s.varieties} note="Kawy z udziałem odmiany: mieszanka liczy się do każdej odmiany." />
        <Bars title="Palarnie" rows={s.roastersR} />
        <Bars title="Najczęściej pite kawy" rows={s.coffeesR} stacked onPick={setOpenCoffee} note="Dotknij kawy, żeby zobaczyć opis." />
        {s.topRated.length > 0 && (
          <div className="card">
            <h3>⭐ Najwyżej oceniane (journal)</h3>
            {s.topRated.map((r) => (
              <div key={r.label} className="bar stacked pick" onClick={() => r.id && setOpenCoffee(r.id)}>
                <span className="bar-label">{r.label}</span>
                <span className="bar-track"><span className="bar-fill" style={{ width: `${r.avg * 10}%` }} /></span>
                <span className="bar-n">{r.avg.toFixed(1)}<small> ×{r.n}</small></span>
              </div>
            ))}
          </div>
        )}
        <Bars title="Kawiarnie" rows={s.cafeRows} stacked />
        <Bars title="Miasta (kawiarnie)" rows={s.cities} />
        <Bars title="Czym częstowałeś" rows={s.treatTop} stacked />

        <div className="card">
          <h3>Godziny</h3>
          <div className="hist">
            {s.hours.map((n, h) => <div key={h} className="hcol" title={`${h}:00 · ${n}`}><span style={{ height: `${(n / maxH) * 100}%` }} /><small>{h % 3 === 0 ? h : ''}</small></div>)}
          </div>
        </div>
        <div className="card">
          <h3>Dni tygodnia</h3>
          <div className="hist wk">
            {s.wdays.map((n, i) => <div key={i} className="hcol" title={`${WEEKDAYS[i]} · ${n}`}><span style={{ height: `${(n / maxW) * 100}%` }} /><small>{WEEKDAYS[i]}</small></div>)}
          </div>
        </div>
      </>}
      {openCoffee != null && <CoffeeDetail id={openCoffee} onClose={() => setOpenCoffee(null)} />}
    </div>
  )
}
