import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getSettings, saveSettings, type Settings, exportAll, importAll } from '../db'
import { Field, Stepper, toast } from '../ui'
import { seedDemo } from '../demo'
import { MiejscaSettings } from './Miejsca'
import { CloudCard } from './Chmura'
import { useSync, wipeRemote } from '../sync'

export function Ustawienia() {
  const [s, setS] = useState<Settings | null>(null)
  const [busy, setBusy] = useState(false)
  const methods = useLiveQuery(() => db.methods.orderBy('order').toArray(), []) ?? []
  useEffect(() => { getSettings().then(setS) }, [])
  const upd = async (p: Partial<Settings>) => { const n = { ...s!, ...p }; setS(n); await saveSettings(n) }

  const doExport = async () => {
    const data = await exportAll()
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `kawa-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
  }
  const doImport = async (f?: File) => {
    if (!f) return
    if (!confirm('Import ZASTĄPI wszystkie obecne dane danymi z pliku. Kontynuować?')) return
    try {
      await importAll(JSON.parse(await f.text()))
      toast('Zaimportowano dane')
      getSettings().then(setS)
    } catch (e) { alert('Błąd importu: ' + (e as Error).message) }
  }
  const sync = useSync()
  const signedIn = sync.status !== 'off'
  const wipe = async () => {
    if (!confirm(signedIn
      ? 'Usunąć WSZYSTKIE dane z tego urządzenia I Z CHMURY (ze wszystkich urządzeń)? Tego nie da się cofnąć.'
      : 'Usunąć WSZYSTKIE dane z tego urządzenia? Tego nie da się cofnąć.')) return
    try { await wipeRemote() } catch (e) { alert('Nie udało się usunąć danych w chmurze: ' + (e as Error).message); return }
    await db.delete(); location.reload()
  }

  if (!s) return null
  return (
    <div className="screen">
      <CloudCard />
      <div className="card">
        <h3>Wartości domyślne</h3>
        <Field label="Wielkość porcji (g)"><Stepper value={s.portionG} onChange={(v) => upd({ portionG: v })} step={0.5} min={1} /></Field>
        <Field label="Dawka przy kawie z paczki (g)"><Stepper value={s.doseG} onChange={(v) => upd({ doseG: v })} step={0.5} min={1} /></Field>
        <Field label="Domyślna metoda w domu">
          <select value={s.defaultMethodId ?? ''} onChange={(e) => upd({ defaultMethodId: e.target.value ? Number(e.target.value) : undefined })}>
            <option value="">—</option>
            {methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Field>
      </div>
      <MiejscaSettings />
      <div className="card">
        <h3>Kopia zapasowa</h3>
        <p className="muted small">{signedIn
          ? 'Dane są w chmurze. Eksport to dodatkowa kopia w pliku, np. przed większymi zmianami.'
          : 'Bez logowania dane są zapisane tylko na tym urządzeniu. Rób eksport co jakiś czas albo zaloguj się do chmury.'}</p>
        <div className="row-btns wrap">
          <button className="btn" onClick={doExport}>⬇️ Eksportuj (JSON)</button>
          <label className="btn">⬆️ Importuj<input type="file" accept="application/json" hidden onChange={(e) => doImport(e.target.files?.[0])} /></label>
        </div>
      </div>
      {!signedIn && <div className="card">
        <h3>🧪 Dane testowe</h3>
        <p className="muted small">Wczytuje przykładowe palarnie, kawy, paczki, kawiarnie i ok. 2 miesiące wypitych kaw, żeby przetestować aplikację. Zastępuje obecne dane. Przed 1 stycznia usuń je przyciskiem poniżej.</p>
        <button className="btn" disabled={busy} onClick={async () => {
          if (!confirm('Wczytać dane testowe? Obecne dane zostaną zastąpione.')) return
          setBusy(true); await seedDemo(); location.reload()
        }}>{busy ? 'Wczytuję…' : 'Wczytaj dane testowe'}</button>
        <p className="muted small">Niedostępne po zalogowaniu do chmury, żeby nie wymieszać ich z prawdziwymi danymi.</p>
      </div>}
      <div className="card">
        <h3>Strefa niebezpieczna</h3>
        <button className="btn danger" onClick={wipe}>Usuń wszystkie dane</button>
      </div>
      <p className="muted small center">Kawa · wersja 0.2</p>
    </div>
  )
}
