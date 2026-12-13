import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Journal, type Drink, FLAVOR_NOTES, ratioText, recipeSummary, hasJournal } from './db'
import { Field, MultiInput, SuggestInput, fmtDate, Empty } from './ui'

const RECIPE_KEYS = ['dose', 'water', 'temp', 'grinder', 'grind', 'time', 'waterType', 'technique'] as const

/** Skala 1..max jako przyciski; ponowne kliknięcie czyści */
export function Scale({ value, onChange, max = 5 }: { value?: number; onChange: (v?: number) => void; max?: number }) {
  return (
    <div className={'scale' + (max > 5 ? ' wide' : '')}>
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button key={n} type="button" className={value != null && n <= value ? 'on' : ''} onClick={() => onChange(n === value ? undefined : n)}>{n}</button>
      ))}
    </div>
  )
}

const num = (v: string) => (v.trim() === '' ? undefined : Number(v.replace(',', '.')))

/** Wszystkie wpisy journala dla kawy (najnowsze pierwsze) */
export function useCoffeeJournal(coffeeId?: number) {
  return useLiveQuery(async () => {
    if (!coffeeId) return []
    const ds = await db.drinks.where('coffeeId').equals(coffeeId).toArray()
    return ds.filter((d) => hasJournal(d.journal)).sort((a, b) => b.date.localeCompare(a.date))
  }, [coffeeId]) ?? []
}

export function JournalSection({ value, onChange, coffeeId, drinkId }: {
  value: Journal; onChange: (j: Journal) => void; coffeeId?: number; drinkId?: number
}) {
  const j = value
  const set = <K extends keyof Journal>(k: K, v: Journal[K]) => onChange({ ...j, [k]: v })
  const history = useCoffeeJournal(coffeeId).filter((d) => d.id !== drinkId)
  const allJournal = useLiveQuery(async () => (await db.drinks.toArray()).map((d) => d.journal).filter(Boolean) as Journal[], []) ?? []
  const grinders = useMemo(() => [...new Set(allJournal.map((x) => x.grinder).filter(Boolean))] as string[], [allJournal])
  const waters = useMemo(() => [...new Set(allJournal.map((x) => x.waterType).filter(Boolean))] as string[], [allJournal])
  const notes = useMemo(() => [...new Set([...FLAVOR_NOTES, ...allJournal.flatMap((x) => x.notes ?? [])])], [allJournal])
  const best = history.find((d) => d.journal?.best)
  const last = history[0]

  const load = (src?: Drink) => {
    if (!src?.journal) return
    const r: Journal = { ...j }
    for (const k of RECIPE_KEYS) (r as Record<string, unknown>)[k] = src.journal[k]
    onChange(r)
  }

  return (
    <div className="journal">
      {(best || last) && (
        <div className="repeat">
          <span className="muted small">Powtórz przepis:</span>
          {best && <button type="button" className="chip small" onClick={() => load(best)}>⭐ Najlepszy</button>}
          {last && last !== best && <button type="button" className="chip small" onClick={() => load(last)}>↺ Ostatni ({fmtDate(last.date)})</button>}
        </div>
      )}
      {last?.journal?.nextTime && <div className="next-hint">💡 Ostatnio zanotowałeś: <i>{last.journal.nextTime}</i></div>}

      <div className="box-title">Przepis</div>
      <div className="row3">
        <Field label="Kawa (g)"><input inputMode="decimal" value={j.dose ?? ''} onChange={(e) => set('dose', num(e.target.value))} /></Field>
        <Field label="Woda (g)"><input inputMode="decimal" value={j.water ?? ''} onChange={(e) => set('water', num(e.target.value))} /></Field>
        <Field label="Proporcja"><div className="ratio">{ratioText(j) || '—'}</div></Field>
      </div>
      <div className="row3">
        <Field label="Temp. (°C)"><input inputMode="decimal" value={j.temp ?? ''} onChange={(e) => set('temp', num(e.target.value))} /></Field>
        <Field label="Czas"><input value={j.time ?? ''} onChange={(e) => set('time', e.target.value || undefined)} placeholder="2:30" /></Field>
        <Field label="Nastawa"><input value={j.grind ?? ''} onChange={(e) => set('grind', e.target.value || undefined)} placeholder="np. 22" /></Field>
      </div>
      <div className="row2">
        <Field label="Młynek"><SuggestInput value={j.grinder ?? ''} onChange={(v) => set('grinder', v || undefined)} suggestions={grinders} placeholder="np. Comandante" /></Field>
        <Field label="Woda"><SuggestInput value={j.waterType ?? ''} onChange={(v) => set('waterType', v || undefined)} suggestions={waters} placeholder="np. filtrowana" /></Field>
      </div>
      <Field label="Technika">
        <textarea rows={2} value={j.technique ?? ''} onChange={(e) => set('technique', e.target.value || undefined)}
          placeholder="np. inverted, bloom 40 g / 30 s, 2 mieszania, wycisk 30 s" />
      </Field>

      <div className="box-title">Smak</div>
      <Field label="Ocena ogólna"><Scale value={j.rating} onChange={(v) => set('rating', v)} max={10} /></Field>
      <div className="sensory">
        {([['acidity', 'Kwasowość'], ['sweetness', 'Słodycz'], ['body', 'Body'], ['bitterness', 'Goryczka'], ['finish', 'Finisz']] as const).map(([k, l]) => (
          <div key={k} className="sense"><span>{l}</span><Scale value={j[k]} onChange={(v) => set(k, v)} /></div>
        ))}
      </div>
      <Field label="Wyczute nuty">
        <MultiInput value={j.notes ?? []} onChange={(v) => set('notes', v)} suggestions={notes} placeholder="np. brzoskwinia" />
      </Field>
      <Field label="Notatki">
        <textarea rows={2} value={j.comment ?? ''} onChange={(e) => set('comment', e.target.value || undefined)} />
      </Field>
      <Field label="Następnym razem…">
        <input value={j.nextTime ?? ''} onChange={(e) => set('nextTime', e.target.value || undefined)} placeholder="np. drobniej o 1 klik, 93°C" />
      </Field>
      <label className="check"><input type="checkbox" checked={!!j.best} onChange={(e) => set('best', e.target.checked || undefined)} /> ⭐ Najlepszy przepis na tę kawę</label>
    </div>
  )
}

/** Po zapisaniu: tylko jeden najlepszy przepis na kawę */
export async function enforceSingleBest(drinkId: number, coffeeId?: number) {
  if (!coffeeId) return
  const d = await db.drinks.get(drinkId)
  if (!d?.journal?.best) return
  const others = await db.drinks.where('coffeeId').equals(coffeeId).toArray()
  for (const o of others) {
    if (o.id !== drinkId && o.journal?.best) await db.drinks.update(o.id!, { journal: { ...o.journal, best: undefined } })
  }
}

export function JournalHistory({ coffeeId, onOpen }: { coffeeId: number; onOpen?: (d: Drink) => void }) {
  const entries = useCoffeeJournal(coffeeId)
  const methods = useLiveQuery(() => db.methods.toArray(), []) ?? []
  const toggleBest = async (d: Drink) => {
    await db.drinks.update(d.id!, { journal: { ...d.journal, best: d.journal?.best ? undefined : true } })
    await enforceSingleBest(d.id!, coffeeId)
  }
  const rated = entries.filter((e) => e.journal?.rating)
  const avg = rated.length ? rated.reduce((a, e) => a + e.journal!.rating!, 0) / rated.length : 0
  if (!entries.length) return <Empty>Brak wpisów w journalu. Dodasz je przy zapisie wypitej kawy (📓 Journal).</Empty>
  return (
    <div className="list">
      {avg > 0 && <p className="muted small">Średnia ocena: <b>{avg.toFixed(1)}</b> / 10 z {rated.length} prób</p>}
      {entries.map((d) => {
        const j = d.journal!
        return (
          <div key={d.id} className={'jentry' + (j.best ? ' best' : '')}>
            <div className="jhead">
              <button type="button" className="plain grow" onClick={() => onOpen?.(d)}>
                <b>{fmtDate(d.date)}</b> <span className="muted small">{methods.find((m) => m.id === d.methodId)?.name ?? ''}</span>
              </button>
              {j.rating && <span className="score">{j.rating}/10</span>}
              <button type="button" className="icon-btn" title="Najlepszy przepis" onClick={() => toggleBest(d)}>{j.best ? '⭐' : '☆'}</button>
            </div>
            {recipeSummary(j) && <div className="small">{recipeSummary(j)}</div>}
            {j.technique && <div className="small muted">{j.technique}</div>}
            {!!j.notes?.length && <div className="small">🍓 {j.notes.join(', ')}</div>}
            {j.comment && <div className="small">{j.comment}</div>}
            {j.nextTime && <div className="small muted">💡 {j.nextTime}</div>}
          </div>
        )
      })}
    </div>
  )
}
