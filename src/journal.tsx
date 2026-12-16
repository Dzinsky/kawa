import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Journal, type Drink, type BrewStep, FLAVOR_NOTES, ratioText, recipeSummary, hasJournal, stepsText, stepsWater } from './db'
import { norm } from './ui'
import { Field, MultiInput, SuggestInput, fmtDate, Empty } from './ui'

const RECIPE_KEYS = ['dose', 'water', 'temp', 'grinder', 'grind', 'time', 'waterType', 'technique', 'brewer', 'variant', 'steps'] as const

const isAero = (m?: string) => !!m && norm(m).includes('aeropress')
const isPour = (m?: string) => !!m && /v60|chemex|kalita|origami|przelew|drip|melitta/.test(norm(m))
const DEFAULT_BREWERS = (m?: string) => (isAero(m) ? ['AeroPress Original', 'AeroPress Go'] : [])
const DEFAULT_STEPS = (m?: string) =>
  isAero(m) ? ['Bloom', 'Pour', 'Stir', 'Swirl', 'Brew', 'Flip', 'Press']
    : isPour(m) ? ['Bloom', 'Pour', 'Swirl', 'Stir', 'Drawdown']
      : ['Bloom', 'Pour', 'Stir', 'Swirl', 'Brew']

/** "130" → "1:30", "45" → "0:45", "1:3" → "1:03" */
export function fmtClock(v: string): string {
  const t = v.trim()
  if (!t) return ''
  if (t.includes(':')) {
    const [m, sec = '0'] = t.split(':')
    return `${Number(m) || 0}:${String(Math.min(59, Number(sec) || 0)).padStart(2, '0')}`
  }
  const d = t.replace(/\D/g, '')
  if (!d) return ''
  if (d.length <= 2) return `0:${d.padStart(2, '0')}`
  return `${Number(d.slice(0, -2))}:${d.slice(-2)}`
}
const secs = (t: string) => { const [m, s] = fmtClock(t).split(':'); return (Number(m) || 0) * 60 + (Number(s) || 0) }
const clock = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`

function StepsEditor({ steps, onChange, labels, water }: { steps: BrewStep[]; onChange: (s?: BrewStep[]) => void; labels: string[]; water?: number }) {
  const upd = (i: number, p: Partial<BrewStep>) => onChange(steps.map((x, k) => (k === i ? { ...x, ...p } : x)))
  const add = (label: string) => {
    const last = steps.at(-1)
    onChange([...steps, { t: last ? clock(secs(last.t) + 30) : '0:00', label }])
  }
  const poured = stepsWater(steps)
  return (
    <div className="steps">
      {steps.length > 0 && <div className="step-row step-head"><span>czas</span><span>etap</span><span>waga (g)</span><span /></div>}
      {steps.map((x, i) => (
        <div key={i} className="step-row">
          <input className="step-t" inputMode="numeric" value={x.t} onChange={(e) => upd(i, { t: e.target.value })}
            onBlur={(e) => upd(i, { t: fmtClock(e.target.value) })} aria-label="Czas" />
          <input className="step-l" value={x.label} onChange={(e) => upd(i, { label: e.target.value })} aria-label="Etap" />
          <input className="step-g" inputMode="decimal" placeholder={steps.slice(0, i).reduce<number | undefined>((m, y) => y.g ?? m, undefined)?.toString() ?? '—'} value={x.g ?? ''}
            onChange={(e) => upd(i, { g: e.target.value.trim() ? Number(e.target.value.replace(',', '.')) : undefined })} aria-label="Woda (g)" />
          <button type="button" className="icon-btn" onClick={() => { const n = steps.filter((_, k) => k !== i); onChange(n.length ? n : undefined) }}>✕</button>
        </div>
      ))}
      <div className="chips">
        {labels.map((l) => <button key={l} type="button" className="chip small" onClick={() => add(l)}>+ {l}</button>)}
        <button type="button" className="chip small add" onClick={() => add('')}>+ inny</button>
      </div>
      {poured > 0 && <span className="field-hint">Razem wody: <b>{poured} g</b>{water && water !== poured ? ` (w przepisie: ${water} g)` : ''}</span>}
      <span className="field-hint">Czas wpisz cyframi, np. 130 → 1:30. Czas i wodę wpisuj narastająco, tak jak pokazuje waga: np. 0:30 Bloom 30 g, potem Pour 180 g (dolane 150).</span>
    </div>
  )
}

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

export function JournalSection({ value, onChange, coffeeId, drinkId, methodId, methodName }: {
  value: Journal; onChange: (j: Journal) => void; coffeeId?: number; drinkId?: number; methodId?: number; methodName?: string
}) {
  const j = value
  const set = <K extends keyof Journal>(k: K, v: Journal[K]) => onChange({ ...j, [k]: v })
  const history = useCoffeeJournal(coffeeId).filter((d) => d.id !== drinkId)
  const allDrinks = useLiveQuery(() => db.drinks.toArray(), []) ?? []
  const allJournal = useMemo(() => allDrinks.map((d) => d.journal).filter(Boolean) as Journal[], [allDrinks])
  const sameMethod = useMemo(() => allDrinks.filter((d) => methodId && d.methodId === methodId).map((d) => d.journal).filter(Boolean) as Journal[], [allDrinks, methodId])
  const brewers = useMemo(() => [...new Set([...DEFAULT_BREWERS(methodName), ...sameMethod.map((x) => x.brewer).filter(Boolean) as string[], ...(j.brewer ? [j.brewer] : [])])], [sameMethod, methodName, j.brewer])
  const stepLabels = useMemo(() => [...new Set([...DEFAULT_STEPS(methodName), ...sameMethod.flatMap((x) => (x.steps ?? []).map((s) => s.label)).filter(Boolean)])], [sameMethod, methodName])
  const [newBrewer, setNewBrewer] = useState('')
  const lastStep = j.steps?.filter((x) => x.t).at(-1)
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
      <Field label="Sprzęt">
        <div className="chips">
          {brewers.map((b) => <button key={b} type="button" className={'chip' + (j.brewer === b ? ' on' : '')} onClick={() => set('brewer', j.brewer === b ? undefined : b)}>{b}</button>)}
          <input className="chip-input" placeholder="+ inny" value={newBrewer} onChange={(e) => setNewBrewer(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && newBrewer.trim()) { set('brewer', newBrewer.trim()); setNewBrewer('') } }}
            onBlur={() => { if (newBrewer.trim()) { set('brewer', newBrewer.trim()); setNewBrewer('') } }} />
        </div>
      </Field>
      {isAero(methodName) && (
        <Field label="Metoda AeroPress">
          <div className="chips">
            {[['Standard', 'Standard (zwykła)'], ['Inverted', 'Inverted (odwrócona)']].map(([v, l]) => (
              <button key={v} type="button" className={'chip' + (j.variant === v ? ' on' : '')} onClick={() => set('variant', j.variant === v ? undefined : v)}>{l}</button>
            ))}
          </div>
        </Field>
      )}
      <div className="row3">
        <Field label="Kawa (g)"><input inputMode="decimal" value={j.dose ?? ''} onChange={(e) => set('dose', num(e.target.value))} /></Field>
        <Field label="Woda (g)"><input inputMode="decimal" placeholder={String(stepsWater(j.steps) || '')} value={j.water ?? ''} onChange={(e) => set('water', num(e.target.value))} /></Field>
        <Field label="Proporcja"><div className="ratio">{ratioText({ ...j, water: j.water ?? (stepsWater(j.steps) || undefined) }) || '—'}</div></Field>
      </div>
      <div className="row3">
        <Field label="Temp. (°C)"><input inputMode="decimal" value={j.temp ?? ''} onChange={(e) => set('temp', num(e.target.value))} /></Field>
        <Field label="Czas"><input inputMode="numeric" value={j.time ?? ''} onChange={(e) => set('time', e.target.value || undefined)}
          onBlur={(e) => set('time', fmtClock(e.target.value) || undefined)} placeholder={lastStep?.t || '2:30'} /></Field>
        <Field label="Nastawa"><input value={j.grind ?? ''} onChange={(e) => set('grind', e.target.value || undefined)} placeholder="np. 22" /></Field>
      </div>
      <div className="row2">
        <Field label="Młynek"><SuggestInput value={j.grinder ?? ''} onChange={(v) => set('grinder', v || undefined)} suggestions={grinders} placeholder="np. Comandante" /></Field>
        <Field label="Woda"><SuggestInput value={j.waterType ?? ''} onChange={(v) => set('waterType', v || undefined)} suggestions={waters} placeholder="np. filtrowana" /></Field>
      </div>
      <Field label="Etapy">
        <StepsEditor steps={j.steps ?? []} onChange={(v) => set('steps', v)} labels={stepLabels} water={j.water} />
      </Field>
      <Field label="Uwagi do techniki (opcjonalnie)">
        <textarea rows={2} value={j.technique ?? ''} onChange={(e) => set('technique', e.target.value || undefined)}
          placeholder="np. filtr przepłukany, wycisk powoli" />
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
            {!!j.steps?.length && <div className="small muted">⏱ {stepsText(j)}</div>}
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
