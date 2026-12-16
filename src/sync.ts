/**
 * Synchronizacja z chmurą (Supabase).
 *
 * Zasada: aplikacja zawsze pisze do lokalnej bazy (działa offline). Każda zmiana
 * oznacza rekord jako „brudny”. Synchronizacja najpierw wysyła brudne rekordy,
 * potem pobiera zmiany z chmury od ostatniego razu. Przy konflikcie wygrywa
 * nowsza zmiana lokalna, której jeszcze nie wysłano.
 */
import { createClient } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { db, TABLES, type TableName, genId, beforeReplaceAll } from './db'
import { SUPABASE_URL, SUPABASE_KEY } from './config'

export interface RemoteRow { tbl: string; id: string; data: unknown; deleted: boolean; updated_at?: string }
interface Remote {
  session(): Promise<{ userId: string; email: string } | null>
  signIn(email: string, password: string): Promise<void>
  signOut(): Promise<void>
  upsert(rows: RemoteRow[]): Promise<void>
  pull(since: string | null): Promise<RemoteRow[]>
  count(): Promise<number>
  wipe(): Promise<void>
}

// ───────── Supabase ─────────

function supabaseRemote(): Remote {
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'kawa-auth' } })
  const check = (error: { message: string } | null) => { if (error) throw new Error(error.message) }
  return {
    async session() {
      const { data } = await sb.auth.getSession()
      const u = data.session?.user
      return u ? { userId: u.id, email: u.email ?? '' } : null
    },
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password })
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Nieprawidłowy e-mail lub hasło' : error.message)
    },
    async signOut() { await sb.auth.signOut() },
    async upsert(rows) {
      for (let i = 0; i < rows.length; i += 200) {
        const { error } = await sb.from('records').upsert(rows.slice(i, i + 200), { onConflict: 'user_id,tbl,id' })
        check(error)
      }
    },
    async pull(since) {
      const out: RemoteRow[] = []
      for (let from = 0; ; from += 1000) {
        let q = sb.from('records').select('tbl,id,data,deleted,updated_at').order('updated_at').order('tbl').order('id').range(from, from + 999)
        if (since) q = q.gt('updated_at', since)
        const { data, error } = await q
        check(error)
        out.push(...(data as RemoteRow[]))
        if (!data || data.length < 1000) return out
      }
    },
    async count() {
      const { count, error } = await sb.from('records').select('id', { count: 'exact', head: true }).eq('deleted', false)
      check(error)
      return count ?? 0
    },
    async wipe() {
      // oznaczamy jako usunięte (zamiast kasować), żeby inne urządzenia też usunęły dane
      const { error } = await sb.from('records').update({ deleted: true, data: null }).eq('deleted', false)
      check(error)
    },
  }
}

// ───────── Atrapa do testów (tylko w buildzie testowym) ─────────

function fakeRemote(): Remote {
  // „serwer” w localStorage, żeby przetrwał przeładowanie strony
  const w = window as unknown as { __remoteFail?: boolean }
  const RK = 'kawa-fake-remote'
  let cache: RemoteRow[] | null = null
  const rows = () => (cache = JSON.parse(localStorage.getItem(RK) || '[]') as RemoteRow[])
  const save = () => localStorage.setItem(RK, JSON.stringify(cache ?? []))
  const fail = () => { if (w.__remoteFail) throw new Error('offline') }
  let t = Date.parse('2026-01-01T00:00:00Z')
  const LS = 'kawa-fake-session'
  return {
    async session() { return localStorage.getItem(LS) ? { userId: 'test-user', email: localStorage.getItem(LS)! } : null },
    async signIn(email, password) { if (password !== 'haslo') throw new Error('Nieprawidłowy e-mail lub hasło'); localStorage.setItem(LS, email) },
    async signOut() { localStorage.removeItem(LS) },
    async upsert(rs) {
      fail()
      for (const r of rs) {
        t = Math.max(t + 1, Date.now())
        const row = { ...r, data: structuredClone(r.data), updated_at: new Date(t).toISOString() }
        const all = rows()
        const i = all.findIndex((x) => x.tbl === r.tbl && x.id === r.id)
        if (i >= 0) all[i] = row; else all.push(row)
        save()
      }
    },
    async pull(since) { fail(); return rows().filter((r) => !since || r.updated_at! > since).sort((a, b) => a.updated_at!.localeCompare(b.updated_at!)).map((r) => structuredClone(r)) },
    async count() { fail(); return rows().filter((r) => !r.deleted).length },
    async wipe() {
      fail()
      for (const r of rows()) if (!r.deleted) { t = Math.max(t + 1, Date.now()); Object.assign(r, { deleted: true, data: null, updated_at: new Date(t).toISOString() }) }
      save()
    },
  }
}

const remote: Remote = import.meta.env.VITE_FAKE_REMOTE === '1' ? fakeRemote() : supabaseRemote()

// ───────── Stan lokalny synchronizacji ─────────

const DIRTY = 'kawa-dirty'
const META = 'kawa-sync-meta'
type Meta = { userId?: string; cursor?: string | null; lastSync?: string }

let dirty: Record<string, number> = JSON.parse(localStorage.getItem(DIRTY) || '{}')
const saveDirty = () => localStorage.setItem(DIRTY, JSON.stringify(dirty))
const getMeta = (): Meta => JSON.parse(localStorage.getItem(META) || '{}')
const setMeta = (m: Meta) => localStorage.setItem(META, JSON.stringify(m))

const keyOf = (tbl: string, id: unknown) => `${tbl}:${id}`
const idFrom = (tbl: string, id: string) => (tbl === 'kv' ? id : Number(id))

function markDirty(tbl: string, id: unknown) {
  if (id === undefined || id === null) return
  const k = keyOf(tbl, id)
  dirty[k] = (dirty[k] ?? 0) + 1
  saveDirty()
  scheduleSync()
}

// ───────── Śledzenie zmian (hooki Dexie) ─────────

// Zmiany z chmury zapisujemy w transakcji oznaczonej __remote: tych nie śledzimy.
// (Znacznik na transakcji, nie globalny: inne zapisy w tym czasie, np. tworzenie
// domyślnych danych przy otwarciu bazy, muszą zostać wysłane.)
type TxLike = { __remote?: boolean } | undefined
const isRemote = (tx: unknown) => (tx as TxLike)?.__remote === true

for (const t of TABLES) {
  const table = db.table(t)
  table.hook('creating', function (primKey, obj, tx) {
    let id = primKey
    if (t !== 'kv' && (id === undefined || id === null) && (obj as { id?: number }).id == null) {
      id = genId()
      ;(obj as { id?: number }).id = id
    }
    if (!isRemote(tx)) markDirty(t, id ?? (obj as { id?: unknown; key?: unknown }).id ?? (obj as { key?: unknown }).key)
    return id
  })
  table.hook('updating', function (_mods, primKey, _obj, tx) { if (!isRemote(tx)) markDirty(t, primKey) })
  table.hook('deleting', function (primKey, _obj, tx) { if (!isRemote(tx)) markDirty(t, primKey) })
}

async function markAllDirty() {
  for (const t of TABLES) for (const k of await db.table(t).toCollection().primaryKeys()) dirty[keyOf(t, k)] = (dirty[keyOf(t, k)] ?? 0) + 1
  saveDirty()
}
beforeReplaceAll.fn = markAllDirty

// ───────── Status dla interfejsu ─────────

export type SyncState = { user?: string; status: 'off' | 'idle' | 'syncing' | 'error' | 'offline'; error?: string; lastSync?: string; pending: number }
let state: SyncState = { status: 'off', pending: Object.keys(dirty).length, lastSync: getMeta().lastSync }
const listeners = new Set<(s: SyncState) => void>()
function setState(p: Partial<SyncState>) {
  state = { ...state, ...p, pending: Object.keys(dirty).length }
  listeners.forEach((l) => l(state))
}
export function useSync() {
  const [s, setS] = useState(state)
  useEffect(() => { listeners.add(setS); setS(state); return () => { listeners.delete(setS) } }, [])
  return s
}

// ───────── Synchronizacja ─────────

let running = false, again = false, timer: ReturnType<typeof setTimeout> | undefined
export function scheduleSync(ms = 2000) {
  if (state.status === 'off') return
  clearTimeout(timer)
  timer = setTimeout(() => { void syncNow() }, ms)
}

async function push() {
  const snapshot = { ...dirty }
  const keys = Object.keys(snapshot)
  if (!keys.length) return
  const rows: RemoteRow[] = []
  for (const t of TABLES) {
    const ids = keys.filter((k) => k.startsWith(t + ':')).map((k) => k.slice(t.length + 1))
    if (!ids.length) continue
    const recs = await db.table(t).bulkGet(ids.map((id) => idFrom(t, id)))
    ids.forEach((id, i) => rows.push(recs[i] ? { tbl: t, id, data: recs[i], deleted: false } : { tbl: t, id, data: null, deleted: true }))
  }
  await remote.upsert(rows)
  for (const k of keys) if (dirty[k] === snapshot[k]) delete dirty[k]
  saveDirty()
}

async function apply(rows: RemoteRow[]) {
  const tables = [...new Set(rows.map((r) => r.tbl))].filter((t) => (TABLES as readonly string[]).includes(t)) as TableName[]
  if (!tables.length) return
  await db.open()
  await db.transaction('rw', tables.map((t) => db.table(t)), async (tx) => {
    ;(tx as unknown as { __remote: boolean }).__remote = true
    for (const r of rows) {
      if (!tables.includes(r.tbl as TableName) || dirty[keyOf(r.tbl, r.id)]) continue // lokalna niewysłana zmiana wygrywa
      const table = db.table(r.tbl)
      if (r.deleted || r.data == null) await table.delete(idFrom(r.tbl, r.id))
      else await table.put(r.data)
    }
  })
}

async function pull() {
  const meta = getMeta()
  // mały zapas czasu, żeby nie zgubić zmian zapisanych w tej samej chwili
  const since = meta.cursor ? new Date(Date.parse(meta.cursor) - 5000).toISOString() : null
  const rows = await remote.pull(since)
  await apply(rows)
  const last = rows.reduce((m, r) => (r.updated_at && r.updated_at > m ? r.updated_at : m), meta.cursor ?? '')
  setMeta({ ...getMeta(), cursor: last || meta.cursor || null })
}

export async function syncNow() {
  if (state.status === 'off') return
  if (running) { again = true; return }
  running = true
  setState({ status: 'syncing', error: undefined })
  try {
    if (!navigator.onLine) { setState({ status: 'offline' }); return }
    await push()
    await pull()
    const lastSync = new Date().toISOString()
    setMeta({ ...getMeta(), lastSync })
    setState({ status: 'idle', lastSync })
  } catch (e) {
    setState({ status: navigator.onLine ? 'error' : 'offline', error: (e as Error).message })
  } finally {
    running = false
    if (again) { again = false; void syncNow() }
  }
}

// ───────── Logowanie i pierwsze połączenie ─────────

const contentCount = async () =>
  (await Promise.all(['drinks', 'bags', 'coffees', 'cafes', 'roasters'].map((t) => db.table(t).count()))).reduce((a, b) => a + b, 0)

async function replaceLocalWithRemote() {
  await db.open()
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async (tx) => {
    ;(tx as unknown as { __remote: boolean }).__remote = true
    for (const t of TABLES) await db.table(t).clear()
  })
  dirty = {}; saveDirty()
  setMeta({ ...getMeta(), cursor: null })
}

export type ConnectResult = 'ok' | 'conflict'

/** Logowanie. Przy pierwszym połączeniu urządzenia decyduje, skąd wziąć dane. */
export async function signIn(email: string, password: string): Promise<ConnectResult> {
  await remote.signIn(email.trim(), password)
  const s = await remote.session()
  if (!s) throw new Error('Nie udało się zalogować')
  const meta = getMeta()
  if (meta.userId === s.userId && meta.cursor) return start(s.email)
  setMeta({ userId: s.userId, cursor: null })
  const [remoteCount, local] = await Promise.all([remote.count(), contentCount()])
  if (remoteCount === 0) { await markAllDirty(); return start(s.email) } // chmura pusta → wysyłamy dane z urządzenia
  if (local === 0) { await replaceLocalWithRemote(); return start(s.email) } // urządzenie puste → pobieramy z chmury
  setState({ user: s.email, status: 'off' })
  return 'conflict'
}

/** Rozstrzygnięcie, gdy dane są i w chmurze, i na urządzeniu */
export async function resolveConflict(choice: 'replace' | 'merge' | 'cancel') {
  const s = await remote.session()
  if (!s) return
  if (choice === 'cancel') { await signOut(); return }
  if (choice === 'replace') await replaceLocalWithRemote()
  else await markAllDirty()
  await start(s.email)
}

async function start(email: string): Promise<ConnectResult> {
  setState({ user: email, status: 'idle' })
  await syncNow()
  return 'ok'
}

export async function signOut() {
  await syncNow().catch(() => {})
  await remote.signOut()
  // Urządzenie pamięta konto i punkt synchronizacji: ponowne logowanie na to samo
  // konto wznawia synchronizację bez pytań (zmiany z czasu wylogowania zostaną wysłane).
  setMeta({ ...getMeta(), lastSync: undefined })
  setState({ user: undefined, status: 'off', lastSync: undefined, error: undefined })
}

/** Usuwa dane w chmurze (przy „Usuń wszystkie dane”) */
export async function wipeRemote() {
  if (state.status === 'off') return
  await remote.wipe()
  dirty = {}; saveDirty()
  setMeta({ ...getMeta(), cursor: null })
}

export const isSignedIn = () => state.status !== 'off'

/** Start aplikacji: wznowienie sesji i automatyczna synchronizacja */
export async function initSync() {
  await db.open() // najpierw baza (i ew. domyślne dane), potem synchronizacja
  const s = await remote.session().catch(() => null)
  const meta = getMeta()
  if (s && meta.userId === s.userId) {
    setState({ user: s.email, status: 'idle' })
    void syncNow()
  }
  window.addEventListener('online', () => scheduleSync(500))
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleSync(300) })
  setInterval(() => { if (document.visibilityState === 'visible') scheduleSync(0) }, 60_000)
}
