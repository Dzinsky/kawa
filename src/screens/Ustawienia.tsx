import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getSettings, saveSettings, type Settings, exportAll, importAll, mergeCatalog } from '../db'
import { Field, Stepper, toast } from '../ui'
import { seedDemo } from '../demo'
import { MiejscaSettings } from './Miejsca'
import { CloudCard } from './Chmura'
import { useSync } from '../sync'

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
  const doMerge = async (f?: File) => {
    if (!f) return
    try {
      const r = await mergeCatalog(JSON.parse(await f.text()))
      toast(`Dodano ${r.addedCoffees} kaw i ${r.addedRoasters} palarni` + (r.skipped ? `, pominięto ${r.skipped} (już były w katalogu)` : ''))
    } catch (e) { alert('Błąd: ' + (e as Error).message) }
  }
  const sync = useSync()
  const signedIn = sync.status !== 'off'
  const clearDemo = async () => {
    if (!confirm('Usunąć dane testowe z tego urządzenia?')) return
    await db.delete(); location.reload()
  }

  if (!s) return null
  return (
    <div className="screen">
      <CloudCard />
      <div className="card">
        <h3>Wartości domyślne</h3>
        <Field label="Wielkość porcji (g)"><Stepper value={s.portionG} onChange={(v) => upd({ portionG: v })} step={0.5} min={1} /></Field>
        <Field label="Domyślna ilość kawy przy parzeniu (g)"><Stepper value={s.doseG} onChange={(v) => upd({ doseG: v })} step={0.5} min={1} /></Field>
        <Field label="Domyślna metoda w domu">
          <select value={s.defaultMethodId ?? ''} onChange={(e) => upd({ defaultMethodId: e.target.value ? Number(e.target.value) : undefined })}>
            <option value="">—</option>
            {methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Field>
        <Field label="Domyślny młynek (journal w domu)"><input value={s.grinder ?? ''} onChange={(e) => upd({ grinder: e.target.value })} placeholder="np. Timemore S3" /></Field>
        <Field label="Domyślna woda (journal w domu)"><input value={s.waterType ?? ''} onChange={(e) => upd({ waterType: e.target.value })} placeholder="np. z filtra" /></Field>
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
        <p className="muted small">Plik z kawami do katalogu (np. przygotowany przez Claude ze zdjęć opakowań) dodaje się bez kasowania obecnych danych. Kawy, które już są w katalogu, zostaną pominięte.</p>
        <label className="btn">➕ Dodaj kawy z pliku<input type="file" accept="application/json,.json" hidden onChange={(e) => { doMerge(e.target.files?.[0]); e.target.value = '' }} /></label>
      </div>
      {!signedIn && <div className="card">
        <h3>🧪 Dane testowe</h3>
        <p className="muted small">Wczytuje przykładowe palarnie, kawy, paczki, kawiarnie i ok. 2 miesiące wypitych kaw, żeby przetestować aplikację. Zastępuje obecne dane. Przed zalogowaniem do chmury usuń je przyciskiem poniżej.</p>
        <div className="row-btns wrap">
        <button className="btn" disabled={busy} onClick={async () => {
          if (!confirm('Wczytać dane testowe? Obecne dane zostaną zastąpione.')) return
          setBusy(true); await seedDemo(); location.reload()
        }}>{busy ? 'Wczytuję…' : 'Wczytaj dane testowe'}</button>
        <button className="btn danger" disabled={busy} onClick={clearDemo}>Usuń dane testowe</button>
        </div>
        <p className="muted small">Niedostępne po zalogowaniu do chmury, żeby nie wymieszać ich z prawdziwymi danymi.</p>
      </div>}
      <p className="muted small center">Kawa · wersja 0.6</p>
    </div>
  )
}
