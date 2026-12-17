import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, PLACES, BLEND, fmtNo, hasJournal } from '../db'
import { Chips, Empty, useRoasterMap } from '../ui'

type Row = { label: string; n: number }
const count = (items: string[]): Row[] => {
  const m = new Map<string, number>()
  for (const i of items) m.set(i, (m.get(i) ?? 0) + 1)
  return [...m.entries()].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n)
}

function Bars({ title, rows, total, limit = 8, note, stacked }: { title: string; rows: Row[]; total?: number; limit?: number; note?: string; stacked?: boolean }) {
  const [all, setAll] = useState(false)
  if (!rows.length) return null
  const max = rows[0].n
  const shown = all ? rows : rows.slice(0, limit)
  return (
    <div className="card">
      <h3>{title}</h3>
      {note && <p className="muted small">{note}</p>}
      {shown.map((r) => (
        <div key={r.label} className={'bar' + (stacked ? ' stacked' : '')}>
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

export function Statystyki() {
  const nowY = new Date().getFullYear()
  const [year, setYear] = useState<number | 0>(nowY)
  const drinksAll = useLiveQuery(() => db.drinks.toArray(), []) ?? []
  const coffees = useLiveQuery(() => db.coffees.toArray(), []) ?? []
  const bagsAll = useLiveQuery(() => db.bags.toArray(), []) ?? []
  const cafes = useLiveQuery(() => db.cafes.toArray(), []) ?? []
  const methods = useLiveQuery(() => db.methods.toArray(), []) ?? []
  const stock = useLiveQuery(() => db.stock.toArray(), []) ?? []
  const spots = useLiveQuery(() => db.spots.toArray(), []) ?? []
  const roasters = useRoasterMap()

  const years = useMemo(() => [...new Set([nowY, ...drinksAll.map((d) => new Date(d.date).getFullYear())])].sort((a, b) => b - a), [drinksAll, nowY])
  const inYear = (iso: string) => !year || new Date(iso).getFullYear() === year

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
    const homeGrams = drinks.filter((d) => d.place === 'dom').reduce((a, d) => a + (d.grams ?? 0), 0)
    const treats = stock.filter((e) => e.type === 'treat' && inYear(e.date))
    const bagsYear = bagsAll.filter((b) => inYear(b.createdAt))
    const spent = bagsYear.reduce((a, b) => a + (b.price ?? 0), 0)
    const days = new Map<string, number>()
    for (const d of drinks) { const k = new Date(d.date).toDateString(); days.set(k, (days.get(k) ?? 0) + 1) }
    // najdłuższa seria
    const sorted = [...days.keys()].map((k) => new Date(k).getTime()).sort((a, b) => a - b)
    let best = 0, cur = 0, prev = 0
    for (const t of sorted) { cur = prev && Math.round((t - prev) / 864e5) === 1 ? cur + 1 : 1; best = Math.max(best, cur); prev = t }
    const record = [...days.entries()].sort((a, b) => b[1] - a[1])[0]
    const hours = Array.from({ length: 24 }, (_, h) => drinks.filter((d) => new Date(d.date).getHours() === h).length)
    const wdays = Array.from({ length: 7 }, (_, i) => drinks.filter((d) => (new Date(d.date).getDay() + 6) % 7 === i).length)
    const cafeDrinks = drinks.filter((d) => d.place === 'kawiarnia')
    const cafeSpent = cafeDrinks.reduce((a, d) => a + (d.price ?? 0), 0)
    const cafePriced = cafeDrinks.filter((d) => d.price).length
    const cafeRows = count(cafeDrinks.map((d) => { const c = cafes.find((x) => x.id === d.cafeId); return c ? `${c.name}${c.city ? ' · ' + c.city : ''}` : '?' }))
    const cities = count(cafeDrinks.map((d) => cafes.find((x) => x.id === d.cafeId)?.city || '?'))
    const firstHours = [...days.keys()].map((k) => Math.min(...drinks.filter((d) => new Date(d.date).toDateString() === k).map((d) => { const x = new Date(d.date); return x.getHours() * 60 + x.getMinutes() })))
    const avgFirst = firstHours.length ? Math.round(firstHours.reduce((a, b) => a + b, 0) / firstHours.length) : null
    return {
      drinks, total: drinks.length, byPlace, byMain, kind, homeGrams, treats, spent, bagsYear, best, record, hours, wdays,
      daysWith: days.size, withCoffee,
      countries: count([...withCoffee.flatMap((c) => c.countries), ...drinks.flatMap((d) => d.partial?.countries ?? [])]),
      processes: count([...withCoffee.map((c) => c.process), ...drinks.map((d) => d.partial?.process)].filter(Boolean) as string[]),
      varieties: count([...withCoffee.flatMap((c) => [...c.varieties, ...(c.isBlend ? [BLEND] : [])]), ...drinks.flatMap((d) => d.partial?.varieties ?? [])]),
      roastersR: count([...withCoffee.map((c) => c.roasterId), ...drinks.map((d) => d.partial?.roasterId)].map((id) => roasters.get(id ?? -1)?.name).filter(Boolean) as string[]),
      topRated: (() => {
        const g = new Map<string, number[]>()
        for (const d of drinks) {
          const r = d.journal?.rating
          const c = cm.get(d.coffeeId ?? bm.get(d.bagId ?? -1)?.coffeeId ?? -1)
          if (!r || !c) continue
          const rn = roasters.get(c.roasterId ?? -1)?.name
          const k = rn ? `${c.name} · ${rn}` : c.name
          g.set(k, [...(g.get(k) ?? []), r])
        }
        return [...g.entries()].map(([label, rs]) => ({ label, avg: rs.reduce((a, b) => a + b, 0) / rs.length, n: rs.length }))
          .sort((a, b) => b.avg - a.avg || b.n - a.n).slice(0, 10)
      })(),
      journalCount: drinks.filter((d) => hasJournal(d.journal)).length,
      coffeesR: count(withCoffee.map((c) => { const r = roasters.get(c.roasterId ?? -1)?.name; return r ? `${c.name} · ${r}` : c.name })),
      methodsR: count(drinks.map((d) => methods.find((m) => m.id === d.methodId)?.name).filter(Boolean) as string[]),
      cafeRows, cities, avgFirst, cafeSpent, cafePriced,
      treatPortions: treats.reduce((a, e) => a + Math.abs(e.portions ?? 0), 0),
      treatTop: count(treats.map((e) => { const b = bm.get(e.bagId); return b ? `${fmtNo(b.catalogNo)} ${cm.get(b.coffeeId)?.name ?? ''}` : '?' })),
    }
  }, [drinksAll, coffees, bagsAll, cafes, methods, stock, roasters, spots, year]) // eslint-disable-line

  const maxH = Math.max(1, ...s.hours), maxW = Math.max(1, ...s.wdays)
  const fmtMin = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`

  return (
    <div className="screen">
      <Chips value={year} onChange={setYear} options={[...years.map((y) => ({ value: y, label: String(y) })), { value: 0, label: 'Od początku' }]} />
      {s.total === 0 ? <Empty>Brak kaw w tym okresie.</Empty> : <>
        <div className="kpis">
          <div className="kpi"><b>{s.total}</b><span>wypitych kaw</span></div>
          <div className="kpi"><b>{s.daysWith ? (s.total / s.daysWith).toFixed(1) : 0}</b><span>średnio dziennie*</span></div>
          <div className="kpi"><b>{(s.homeGrams / 1000).toFixed(2)} kg</b><span>ziarna w domu</span></div>
          <div className="kpi"><b>{s.best}</b><span>dni z rzędu (rekord)</span></div>
          <div className="kpi"><b>{s.record?.[1] ?? 0}</b><span>kaw jednego dnia{s.record ? ` (${new Date(s.record[0]).toLocaleDateString('pl-PL')})` : ''}</span></div>
          <div className="kpi"><b>{s.avgFirst != null ? fmtMin(s.avgFirst) : '—'}</b><span>średnio pierwsza kawa</span></div>
          <div className="kpi"><b>{s.bagsYear.length}</b><span>kupionych paczek</span></div>
          <div className="kpi"><b>{Math.round(s.spent)} zł</b><span>na ziarno</span></div>
          {s.cafePriced > 0 && <div className="kpi"><b>{Math.round(s.cafeSpent)} zł</b><span>w kawiarniach (śr. {(s.cafeSpent / s.cafePriced).toFixed(0)} zł)</span></div>}
          <div className="kpi"><b>{s.treats.length}</b><span>poczęstunków 🎁</span></div>
          <div className="kpi"><b>{s.journalCount}</b><span>wpisów w journalu 📓</span></div>
        </div>
        <p className="muted small">* w dni, w które piłeś kawę</p>

        <Bars title="Gdzie" rows={s.byMain} total={s.total} />
        <Bars title="Miejsca" rows={s.byPlace} total={s.total} note="Dom, kawiarnie i każde zapisane miejsce osobno." />
        <Bars title="Jaka kawa" rows={s.kind} total={s.total} />
        <Bars title="Metody" rows={s.methodsR} total={s.total} />
        <Bars title="Kraje" rows={s.countries} note="Kawy z kilku krajów liczą się do każdego z nich. Wliczone też „jakaś speciality”, jeśli wpisałeś kraj." />
        <Bars title="Obróbka" rows={s.processes} />
        <Bars title="Odmiany" rows={s.varieties} note="Kawy z udziałem odmiany: mieszanka liczy się do każdej odmiany." />
        <Bars title="Palarnie" rows={s.roastersR} />
        <Bars title="Najczęściej pite kawy" rows={s.coffeesR} stacked />
        {s.topRated.length > 0 && (
          <div className="card">
            <h3>⭐ Najwyżej oceniane (journal)</h3>
            {s.topRated.map((r) => (
              <div key={r.label} className="bar stacked">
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
    </div>
  )
}
