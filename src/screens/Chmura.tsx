import { useState } from 'react'
import { useSync, signIn, signOut, syncNow, resolveConflict } from '../sync'
import { Field, toast } from '../ui'

const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString('pl-PL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—')

export function CloudCard() {
  const s = useSync()
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [err, setErr] = useState('')

  const login = async () => {
    setBusy(true); setErr('')
    try {
      const r = await signIn(email, pw)
      if (r === 'conflict') setConflict(true)
      else { toast('☁️ Zalogowano, dane są synchronizowane'); setPw('') }
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const resolve = async (c: 'replace' | 'merge' | 'cancel') => {
    setBusy(true)
    try { await resolveConflict(c); setConflict(false); if (c !== 'cancel') toast('☁️ Połączono z chmurą') } finally { setBusy(false) }
  }

  if (conflict) return (
    <div className="card cloud warn-card">
      <h3>☁️ Dane są i w chmurze, i na tym urządzeniu</h3>
      <p className="small">Co zrobić z danymi na tym urządzeniu?</p>
      <button className="btn primary" disabled={busy} onClick={() => resolve('replace')}>Zastąp danymi z chmury (zalecane)</button>
      <p className="muted small">Dane na tym urządzeniu zostaną usunięte i zastąpione tym, co jest w chmurze.</p>
      <button className="btn" disabled={busy} onClick={() => resolve('merge')}>Połącz oba zestawy</button>
      <p className="muted small">Nic nie zginie, ale mogą powstać duplikaty (np. metody i miejsca utworzone osobno na obu urządzeniach).</p>
      <button className="btn ghost" disabled={busy} onClick={() => resolve('cancel')}>Anuluj i wyloguj</button>
    </div>
  )

  if (s.status === 'off') return (
    <div className="card cloud">
      <h3>☁️ Chmura</h3>
      <p className="muted small">Zaloguj się, żeby dane były bezpieczne w chmurze i takie same na telefonie i laptopie. Aplikacja dalej działa bez internetu.</p>
      <Field label="E-mail"><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <Field label="Hasło"><input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && login()} /></Field>
      {err && <p className="err small">{err}</p>}
      <button className="btn primary" disabled={busy || !email || !pw} onClick={login}>{busy ? 'Łączę…' : 'Zaloguj'}</button>
    </div>
  )

  const label = { idle: '✅ Zsynchronizowane', syncing: '⏳ Synchronizuję…', error: '⚠️ Błąd synchronizacji', offline: '📴 Brak internetu, wyślę później', off: '' }[s.status]
  return (
    <div className="card cloud">
      <h3>☁️ Chmura</h3>
      <p className="small">Zalogowany jako <b>{s.user}</b></p>
      <p className="small">{label}{s.pending > 0 && s.status !== 'syncing' ? ` · do wysłania: ${s.pending}` : ''}</p>
      {s.error && s.status === 'error' && <p className="err small">{s.error}</p>}
      <p className="muted small">Ostatnia synchronizacja: {fmt(s.lastSync)}</p>
      <div className="row-btns">
        <button className="btn" onClick={() => syncNow()}>🔄 Synchronizuj teraz</button>
        <button className="btn ghost" onClick={async () => { if (confirm('Wylogować? Dane zostaną na tym urządzeniu, ale przestaną się synchronizować.')) await signOut() }}>Wyloguj</button>
      </div>
    </div>
  )
}
