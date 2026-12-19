import Dexie, { type Table } from 'dexie'

// ───────── Typy ─────────

export type RoastProfile = '' | 'filtr' | 'espresso' | 'omni'

export interface Roaster {
  id?: number
  name: string
  city?: string
}

export interface Coffee {
  id?: number
  roasterId?: number
  name: string
  countries: string[]
  regions: string[]
  details: string // plantator, farma, zbiór, lot…
  varieties: string[]
  isBlend: boolean
  process: string
  altitude: string // np. "1900–2100"
  roast: RoastProfile
  packageNotes: string // noty z opakowania
  photo?: string // dataURL (zmniejszone)
  createdAt: string
}

export interface Bag {
  id?: number
  catalogNo: number
  coffeeId: number
  weightG: number
  remainingG: number // gramy w paczce (poza porcjami)
  packageFinished: boolean
  portionsLeft: number
  portionG: number
  price?: number
  roastDate?: string
  createdAt: string
}

export type StockType = 'portion' | 'finish' | 'treat' | 'adjust' | 'brew'

export interface StockEvent {
  id?: number
  bagId: number
  type: StockType
  date: string
  portions?: number // + / -
  grams?: number // + / -
  drinkId?: number
  note?: string
}

export interface Cafe {
  id?: number
  name: string
  city: string
  roasterIds: number[]
}

export interface Method {
  id?: number
  name: string
  order: number
}

export type Place = 'dom' | 'kawiarnia' | 'inne'

/** Zapisane miejsce w kategorii INNE (Biuro, Po Bandzie, U Tomka…) */
export interface Spot {
  id?: number
  name: string
  icon: string
  coffee?: 'noname' | 'speciality' | number // domyślna kawa: NONAME, jakaś speciality albo kawa z katalogu
  methodId?: number // domyślna metoda (np. ekspres ciśnieniowy w biurze)
  price?: number // domyślna cena kawy w tym miejscu (zł)
  quick: boolean // szybki przycisk +1 na ekranie głównym
  order: number
}

/** Częściowa wiedza o kawie: "jakaś Brazylia" */
export interface PartialCoffee {
  roasterId?: number
  countries: string[]
  varieties?: string[]
  process?: string
}

export interface Drink {
  id?: number
  date: string // ISO
  place: Place
  coffeeId?: number
  bagId?: number
  source?: 'porcja' | 'paczka'
  grams?: number
  methodId?: number
  cafeId?: number
  spotId?: number
  noname?: boolean // kawa nie-speciality
  partial?: PartialCoffee
  note?: string
  price?: number // zł, w kawiarni
  journal?: Journal
}

/** Coffee journal: przepis + profil smakowy */
export interface BrewStep {
  t: string // moment, np. 0:30
  label: string // np. Bloom, Pour, Stir, Brew, Press
  g?: number // stan wagi po tym etapie, narastająco (opcjonalnie)
}

export interface Journal {
  // przepis
  dose?: number // g kawy
  water?: number // g wody
  temp?: number // °C
  grinder?: string
  grind?: string // nastawa
  time?: string // np. 2:30
  waterType?: string
  technique?: string
  brewer?: string // sprzęt, np. AeroPress Go
  variant?: string // np. Standard / Inverted
  steps?: BrewStep[] // etapy parzenia
  // profil smakowy
  rating?: number // 1–10
  acidity?: number // 1–5
  sweetness?: number
  body?: number
  bitterness?: number
  finish?: number
  notes?: string[] // wyczute nuty
  comment?: string
  nextTime?: string
  best?: boolean // najlepszy przepis na tę kawę
}

export const FLAVOR_NOTES = [
  'cytryna', 'limonka', 'grejpfrut', 'pomarańcza', 'bergamotka', 'mandarynka', 'truskawka', 'malina', 'jagoda',
  'czarna porzeczka', 'wiśnia', 'czereśnia', 'brzoskwinia', 'morela', 'nektarynka', 'ananas', 'mango', 'marakuja',
  'liczi', 'arbuz', 'zielone jabłko', 'czerwone jabłko', 'gruszka', 'winogrono', 'śliwka', 'suszona śliwka',
  'rodzynki', 'figa', 'daktyl', 'jaśmin', 'kwiat pomarańczy', 'hibiskus', 'róża', 'lawenda', 'czarna herbata',
  'zielona herbata', 'earl grey', 'karmel', 'miód', 'panela', 'brązowy cukier', 'trzcina cukrowa', 'toffi', 'syrop klonowy',
  'mleczna czekolada', 'gorzka czekolada', 'kakao', 'orzech laskowy', 'migdał', 'orzech włoski', 'wanilia', 'cynamon',
  'kardamon', 'goździk', 'pieprz', 'imbir', 'wino', 'rum', 'whisky', 'tytoń', 'cedr', 'guma balonowa',
]

/** Czy journal ma jakąkolwiek treść */
export const hasJournal = (j?: Journal) =>
  !!j && Object.entries(j).some(([k, v]) => k !== 'best' && k !== 'dose' && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0))

export const stepsText = (j?: Journal) => (j?.steps ?? []).map((x) => `${x.t} ${x.label}${x.g ? ` (${x.g} g)` : ''}`).join(' → ')
/** Woda razem = najwyższy odczyt wagi z etapów (wpisy są narastające) */
export const stepsWater = (steps?: BrewStep[]) => Math.max(0, ...(steps ?? []).map((x) => x.g ?? 0))

export const ratioText = (j?: Journal) => (j?.dose && j?.water ? `1:${(j.water / j.dose).toFixed(1).replace('.0', '')}` : '')

export function recipeSummary(j?: Journal): string {
  if (!j) return ''
  return [
    j.dose && `${j.dose} g`, j.water && `${j.water} g wody`, ratioText(j) && `(${ratioText(j)})`, j.temp && `${j.temp}°C`,
    j.time, [j.grinder, j.grind && `${j.grind} klik.`].filter(Boolean).join(' '), j.brewer, j.variant,
  ].filter(Boolean).join(' · ')
}

export interface Settings {
  portionG: number
  defaultMethodId?: number
  doseG: number
  grinder?: string // domyślny młynek w journalu
  waterType?: string // domyślna woda w journalu
}

// ───────── Baza ─────────

class KawaDB extends Dexie {
  roasters!: Table<Roaster, number>
  coffees!: Table<Coffee, number>
  bags!: Table<Bag, number>
  stock!: Table<StockEvent, number>
  cafes!: Table<Cafe, number>
  methods!: Table<Method, number>
  drinks!: Table<Drink, number>
  kv!: Table<{ key: string; value: unknown }, string>
  spots!: Table<Spot, number>

  constructor() {
    super('kawa')
    this.version(1).stores({
      roasters: '++id, name',
      coffees: '++id, roasterId, name',
      bags: '++id, &catalogNo, coffeeId',
      stock: '++id, bagId, type, date, drinkId',
      cafes: '++id, name, city',
      methods: '++id, order',
      drinks: '++id, date, place, coffeeId, bagId, cafeId',
      kv: 'key',
    })
    this.version(2).stores({
      spots: '++id, order',
      drinks: '++id, date, place, coffeeId, bagId, cafeId, spotId',
    }).upgrade(async (tx) => {
      const spots = tx.table('spots')
      const biuro = await spots.add({ name: 'Biuro', icon: '🏢', quick: true, order: 0 })
      const bandzie = await spots.add({ name: 'Po Bandzie', icon: '🎱', coffee: 'noname', quick: true, order: 1 })
      await tx.table('drinks').toCollection().modify((d: Record<string, unknown>) => {
        if (d.place === 'biuro') { d.place = 'inne'; d.spotId = biuro }
        else if (d.place === 'bandzie') { d.place = 'inne'; d.spotId = bandzie; d.noname = true }
      })
    })
    // v3: usunięte "nie wiem" — kawiarnia → jakaś speciality, reszta → NONAME
    this.version(3).stores({}).upgrade(async (tx) => {
      await tx.table('drinks').toCollection().modify((d: Drink) => {
        if (d.place === 'dom' || d.coffeeId || d.noname || d.partial) return
        if (d.place === 'kawiarnia') d.partial = { countries: [] }
        else d.noname = true
      })
      await tx.table('spots').toCollection().modify((s: Spot) => { if (s.coffee === undefined) s.coffee = 'noname' })
    })
    this.on('populate', async () => {
      await this.spots.bulkAdd([
        { name: 'Biuro', icon: '🏢', coffee: 'noname', quick: true, order: 0 },
        { name: 'Po Bandzie', icon: '🎱', coffee: 'noname', quick: true, order: 1 },
      ])
      const names = ['AeroPress', 'V60', 'Espresso', 'Chemex', 'Kalita Wave', 'Batch brew', 'Cold brew', 'Kawa mleczna']
      await this.methods.bulkAdd(names.map((name, order) => ({ name, order })))
      const aero = await this.methods.where('order').equals(0).first()
      await this.kv.put({ key: 'settings', value: { portionG: 12, doseG: 12, defaultMethodId: aero?.id } satisfies Settings })
    })
  }
}

export const db = new KawaDB()

/**
 * Unikalne id rekordów (czas w ms × 1000 + losowa końcówka), żeby telefon i laptop
 * nie nadały tego samego numeru. Mieści się w bezpiecznym zakresie liczb JS.
 */
let lastId = 0
export function genId() {
  let id = Date.now() * 1000 + Math.floor(Math.random() * 1000)
  if (id <= lastId) id = lastId + 1
  lastId = id
  return id
}

// ───────── Pomocnicze ─────────

export const PLACES: { id: Place; label: string; icon: string }[] = [
  { id: 'dom', label: 'Dom', icon: '🏠' },
  { id: 'kawiarnia', label: 'Kawiarnia', icon: '☕' },
  { id: 'inne', label: 'Inne', icon: '📍' },
]
export const placeLabel = (p: Place) => PLACES.find((x) => x.id === p)!

export const COUNTRIES = [
  'Etiopia', 'Kenia', 'Kolumbia', 'Brazylia', 'Gwatemala', 'Kostaryka', 'Panama', 'Honduras', 'Salwador',
  'Nikaragua', 'Meksyk', 'Peru', 'Boliwia', 'Ekwador', 'Rwanda', 'Burundi', 'Uganda', 'Tanzania', 'Kongo (DRK)',
  'Malawi', 'Zambia', 'Jemen', 'Indie', 'Indonezja', 'Papua-Nowa Gwinea', 'Chiny', 'Tajwan', 'Wietnam',
  'Tajlandia', 'Laos', 'Myanmar', 'Filipiny', 'Timor Wschodni', 'Hawaje', 'Jamajka', 'Dominikana', 'Haiti',
]
export const VARIETIES = [
  'Gesha', 'Bourbon', 'Red Bourbon', 'Pink Bourbon', 'Yellow Bourbon', 'Typica', 'Caturra', 'Catuaí', 'Castillo',
  'Colombia', 'SL28', 'SL34', 'Ruiru 11', 'Batian', 'Heirloom (Ethiopian landrace)', '74110', '74112', '74158',
  'Pacamara', 'Maragogype', 'Mundo Novo', 'Catimor', 'Sarchimor', 'Villa Sarchi', 'Pacas', 'Java', 'Sidra',
  'Wush Wush', 'Laurina', 'Eugenioides', 'Tabi', 'Marsellesa', 'Parainema', 'Obatã', 'Arara',
]
export const PROCESSES = [
  'Washed', 'Natural', 'Honey', 'White honey', 'Yellow honey', 'Red honey', 'Black honey', 'Anaerobic natural',
  'Anaerobic washed', 'Carbonic maceration', 'Wet hulled', 'Double fermentation', 'Fake fermentation', 'Thermal shock', 'Infused',
  'Experimental',
]
export const BLEND = 'BLEND'

export async function getSettings(): Promise<Settings> {
  const s = (await db.kv.get('settings'))?.value as Settings | undefined
  return { portionG: 12, doseG: 12, grinder: 'Timemore S3', waterType: 'z filtra', ...(s ?? {}) }
}
export async function saveSettings(s: Settings) {
  await db.kv.put({ key: 'settings', value: s })
}

export const nowIso = () => new Date().toISOString()

export async function nextCatalogNo(): Promise<number> {
  const last = await db.bags.orderBy('catalogNo').last()
  return (last?.catalogNo ?? 0) + 1
}

export const fmtNo = (n: number) => '#' + String(n).padStart(3, '0')

export function coffeeType(c: Pick<Coffee, 'varieties' | 'isBlend'>): string {
  if (c.isBlend) return 'Blend'
  if (c.varieties.length > 1) return 'Mieszanka odmian'
  if (c.varieties.length === 1) return 'Single variety'
  return ''
}

export const bagActive = (b: Bag) => !b.packageFinished || b.portionsLeft > 0

// ───────── Operacje magazynowe ─────────

export async function portionBag(bagId: number, count: number, portionG: number, whole: boolean, date: string) {
  await db.transaction('rw', db.bags, db.stock, async () => {
    const b = await db.bags.get(bagId)
    if (!b) return
    const used = count * portionG
    const remainingG = whole ? 0 : Math.max(0, b.remainingG - used)
    await db.bags.update(bagId, {
      portionsLeft: b.portionsLeft + count,
      portionG,
      remainingG,
      packageFinished: whole ? true : b.packageFinished,
    })
    await db.stock.add({ bagId, type: 'portion', date, portions: count, grams: -(b.remainingG - remainingG) })
  })
}

export async function finishPackage(bagId: number, date: string) {
  await db.transaction('rw', db.bags, db.stock, async () => {
    const b = await db.bags.get(bagId)
    if (!b) return
    await db.bags.update(bagId, { packageFinished: true, remainingG: 0 })
    await db.stock.add({ bagId, type: 'finish', date, grams: -b.remainingG })
  })
}

export async function treat(bagId: number, source: 'porcja' | 'paczka', amount: number, date: string, note?: string) {
  await db.transaction('rw', db.bags, db.stock, async () => {
    const b = await db.bags.get(bagId)
    if (!b) return
    if (source === 'porcja') {
      await db.bags.update(bagId, { portionsLeft: Math.max(0, b.portionsLeft - amount) })
      await db.stock.add({ bagId, type: 'treat', date, portions: -amount, note })
    } else {
      await db.bags.update(bagId, { remainingG: Math.max(0, b.remainingG - amount) })
      await db.stock.add({ bagId, type: 'treat', date, grams: -amount, note })
    }
  })
}

export async function adjust(bagId: number, portionsLeft: number, remainingG: number, date: string) {
  await db.transaction('rw', db.bags, db.stock, async () => {
    const b = await db.bags.get(bagId)
    if (!b) return
    await db.bags.update(bagId, { portionsLeft, remainingG })
    await db.stock.add({
      bagId, type: 'adjust', date, portions: portionsLeft - b.portionsLeft, grams: remainingG - b.remainingG,
    })
  })
}

/** Zapis wypicia. Dla domu odejmuje porcję lub gramy z paczki. */
export async function saveDrink(d: Drink) {
  return db.transaction('rw', db.drinks, db.bags, db.stock, async () => {
    if (d.id) {
      await revertDrinkStock(d.id)
      await db.drinks.put(d)
    } else {
      d.id = await db.drinks.add(d)
    }
    if (d.place === 'dom' && d.bagId) {
      const b = await db.bags.get(d.bagId)
      if (b) {
        if (d.source === 'porcja') {
          await db.bags.update(b.id!, { portionsLeft: Math.max(0, b.portionsLeft - 1) })
          await db.stock.add({ bagId: b.id!, type: 'brew', date: d.date, portions: -1, drinkId: d.id })
        } else if (d.grams) {
          await db.bags.update(b.id!, { remainingG: Math.max(0, b.remainingG - d.grams) })
          await db.stock.add({ bagId: b.id!, type: 'brew', date: d.date, grams: -d.grams, drinkId: d.id })
        }
      }
    }
    return d.id
  })
}

async function revertDrinkStock(drinkId: number) {
  const evs = await db.stock.where('drinkId').equals(drinkId).toArray()
  for (const e of evs) {
    const b = await db.bags.get(e.bagId)
    if (b) {
      await db.bags.update(b.id!, {
        portionsLeft: b.portionsLeft - (e.portions ?? 0),
        remainingG: b.remainingG - (e.grams ?? 0),
      })
    }
    await db.stock.delete(e.id!)
  }
}

export async function deleteDrink(id: number) {
  await db.transaction('rw', db.drinks, db.bags, db.stock, async () => {
    await revertDrinkStock(id)
    await db.drinks.delete(id)
  })
}

/** Usuwa zdarzenie magazynowe i cofa jego wpływ na stan paczki. */
export async function deleteStockEvent(id: number) {
  await db.transaction('rw', db.bags, db.stock, async () => {
    const e = await db.stock.get(id)
    if (!e) return
    const b = await db.bags.get(e.bagId)
    if (b) {
      const patch: Partial<Bag> = {
        portionsLeft: Math.max(0, b.portionsLeft - (e.portions ?? 0)),
        remainingG: Math.max(0, b.remainingG - (e.grams ?? 0)),
      }
      if (e.type === 'finish') patch.packageFinished = false
      await db.bags.update(b.id!, patch)
    }
    await db.stock.delete(id)
  })
}

// ───────── Eksport / import ─────────

export const TABLES = ['roasters', 'coffees', 'bags', 'stock', 'cafes', 'methods', 'drinks', 'kv', 'spots'] as const
export type TableName = (typeof TABLES)[number]

/** Wywoływane przed zastąpieniem danych (import), żeby synchronizacja usunęła stare rekordy w chmurze */
export const beforeReplaceAll: { fn?: () => Promise<void> } = {}

export async function exportAll() {
  const out: Record<string, unknown[]> = {}
  for (const t of TABLES) out[t] = await db.table(t).toArray()
  return { app: 'kawa', version: 1, exportedAt: nowIso(), data: out }
}

export async function importAll(json: { data: Record<string, unknown[]> }) {
  await beforeReplaceAll.fn?.()
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      await db.table(t).clear()
      if (json.data[t]) await db.table(t).bulkAdd(json.data[t])
    }
  })
}

// Dodawanie kaw do katalogu z pliku (bez zastępowania danych).
// Format: { app: 'kawa', kind: 'katalog', roasters: [{ name, city? }], coffees: [{ roaster?, name, ... }] }
export interface CatalogFile {
  app: 'kawa'
  kind: 'katalog'
  roasters?: { name: string; city?: string }[]
  coffees: (Partial<Coffee> & { name: string; roaster?: string })[]
}

const normKey = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/\s+/g, ' ').trim()

export async function mergeCatalog(f: CatalogFile) {
  if (f.app !== 'kawa' || f.kind !== 'katalog' || !Array.isArray(f.coffees)) throw new Error('To nie jest plik z kawami do katalogu')
  let addedRoasters = 0, addedCoffees = 0, skipped = 0
  await db.transaction('rw', db.roasters, db.coffees, async () => {
    const roasters = await db.roasters.toArray()
    const byName = new Map(roasters.map((r) => [normKey(r.name), r]))
    const roasterId = async (name?: string, city?: string) => {
      if (!name?.trim()) return undefined
      const ex = byName.get(normKey(name))
      if (ex) {
        if (city && !ex.city) await db.roasters.update(ex.id!, { city })
        return ex.id
      }
      const r: Roaster = { name: name.trim(), ...(city ? { city } : {}) }
      r.id = await db.roasters.add(r)
      byName.set(normKey(name), r)
      addedRoasters++
      return r.id
    }
    for (const r of f.roasters ?? []) await roasterId(r.name, r.city)
    const existing = await db.coffees.toArray()
    const keys = new Set(existing.map((c) => `${c.roasterId ?? ''}|${normKey(c.name)}`))
    for (const { roaster, id: _id, ...c } of f.coffees) {
      const rid = await roasterId(roaster)
      const key = `${rid ?? ''}|${normKey(c.name)}`
      if (keys.has(key)) { skipped++; continue }
      keys.add(key)
      await db.coffees.add({
        countries: [], regions: [], details: '', varieties: [], isBlend: false, process: '', altitude: '',
        roast: '', packageNotes: '', createdAt: nowIso(), ...c, roasterId: rid,
      })
      addedCoffees++
    }
  })
  return { addedRoasters, addedCoffees, skipped }
}
