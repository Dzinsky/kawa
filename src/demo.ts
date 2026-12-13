import { db, portionBag, finishPackage, treat, saveDrink, type Coffee } from './db'

// Dane testowe: zmyślone palarnie, kawy i kawiarnie.
let seed = 42
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]

const ROASTERS = ['Prażalnia Północ', 'Ziarno i Ogień', 'Kolektyw Wypał', 'Nordic Bean Lab', 'Palarnia Pod Lipą']

const COFFEES: (Omit<Coffee, 'createdAt' | 'roasterId' | 'details' | 'roast'> & { r: number; roast?: Coffee['roast']; details?: string })[] = [
  { r: 0, name: 'Ethiopia Guji Hambela', countries: ['Etiopia'], regions: ['Guji'], varieties: ['Heirloom (Ethiopian landrace)'], isBlend: false, process: 'Natural', altitude: '2100–2300', packageNotes: 'truskawka, jaśmin, kakao', roast: 'filtr', details: 'Stacja Dimtu, zbiór 2025/26' },
  { r: 0, name: 'Kenya Nyeri Gatomboya', countries: ['Kenia'], regions: ['Nyeri'], varieties: ['SL28', 'SL34'], isBlend: false, process: 'Washed', altitude: '1750', packageNotes: 'czarna porzeczka, grejpfrut, trzcina', roast: 'filtr' },
  { r: 1, name: 'Colombia Huila Pink Bourbon', countries: ['Kolumbia'], regions: ['Huila'], varieties: ['Pink Bourbon'], isBlend: false, process: 'Washed', altitude: '1800', packageNotes: 'arbuz, hibiskus, panela', roast: 'filtr' },
  { r: 1, name: 'Panama Boquete Gesha', countries: ['Panama'], regions: ['Boquete'], varieties: ['Gesha'], isBlend: false, process: 'Natural', altitude: '1650', packageNotes: 'bergamotka, brzoskwinia, miód', roast: 'filtr', details: 'Finca limitowana, mikrolot 12' },
  { r: 1, name: 'Colombia Cauca Fake Fermentation', countries: ['Kolumbia'], regions: ['Cauca'], varieties: ['Castillo', 'Caturra'], isBlend: false, process: 'Fake fermentation', altitude: '1900', packageNotes: 'mango, guma balonowa, rum', roast: 'omni' },
  { r: 2, name: 'Rwanda Nyamasheke', countries: ['Rwanda'], regions: ['Nyamasheke'], varieties: ['Red Bourbon'], isBlend: false, process: 'Honey', altitude: '1850', packageNotes: 'czerwone jabłko, herbata, karmel', roast: 'filtr' },
  { r: 2, name: 'Brazil Mantiqueira', countries: ['Brazylia'], regions: ['Sul de Minas'], varieties: ['Yellow Bourbon'], isBlend: false, process: 'Natural', altitude: '1300', packageNotes: 'orzech laskowy, mleczna czekolada', roast: 'espresso' },
  { r: 3, name: 'Costa Rica Tarrazú Anaerobic', countries: ['Kostaryka'], regions: ['Tarrazú'], varieties: ['Catuaí', 'Caturra'], isBlend: false, process: 'Anaerobic natural', altitude: '1700', packageNotes: 'wiśnia, wino, cynamon', roast: 'filtr' },
  { r: 3, name: 'Ethiopia Sidama Bensa', countries: ['Etiopia'], regions: ['Sidama'], varieties: ['74158'], isBlend: false, process: 'Washed', altitude: '2200', packageNotes: 'cytryna, kwiat pomarańczy, herbata', roast: 'filtr' },
  { r: 4, name: 'Dom Blend', countries: ['Brazylia', 'Etiopia'], regions: [], varieties: [], isBlend: true, process: 'Natural', altitude: '', packageNotes: 'czekolada, suszona śliwka', roast: 'espresso' },
  { r: 4, name: 'Guatemala Huehuetenango', countries: ['Gwatemala'], regions: ['Huehuetenango'], varieties: ['Bourbon', 'Caturra', 'Pache'], isBlend: false, process: 'Washed', altitude: '1900', packageNotes: 'zielone jabłko, brązowy cukier', roast: 'omni' },
  { r: 2, name: 'Burundi Kayanza', countries: ['Burundi'], regions: ['Kayanza'], varieties: ['Red Bourbon'], isBlend: false, process: 'Washed', altitude: '1800', packageNotes: 'malina, limonka, czarna herbata', roast: 'filtr' },
]

const CAFES = [
  { name: 'Ziarnko', city: 'Warszawa', r: [0, 1] },
  { name: 'Przelew', city: 'Warszawa', r: [3] },
  { name: 'Filtr & Spółka', city: 'Kraków', r: [2, 4] },
  { name: 'Mała Czarna', city: 'Wrocław', r: [1] },
  { name: 'Drip Bar', city: 'Gdańsk', r: [0, 3] },
]

export async function seedDemo() {
  seed = 42
  await db.delete()
  await db.open() // populate: metody + ustawienia
  const methods = await db.methods.orderBy('order').toArray()
  const m = (n: string) => methods.find((x) => x.name === n)!.id!

  const rIds = await Promise.all(ROASTERS.map((name) => db.roasters.add({ name })))
  const now = Date.now()
  const day = 864e5
  const start = now - 70 * day
  const cIds: number[] = []
  for (const c of COFFEES) {
    const { r, ...rest } = c
    cIds.push(await db.coffees.add({ ...rest, roasterId: rIds[r], details: c.details ?? '', roast: c.roast ?? '', createdAt: new Date(start).toISOString() }))
  }
  const cafeIds = await Promise.all(CAFES.map((c) => db.cafes.add({ name: c.name, city: c.city, roasterIds: c.r.map((i) => rIds[i]) })))

  // Miejsca w INNE: Biuro ma przypisaną kawę, Po Bandzie = NONAME, plus U Tomka
  const spots = await db.spots.toArray()
  const biuro = spots.find((x) => x.name === 'Biuro')!
  const bandzie = spots.find((x) => x.name === 'Po Bandzie')!
  await db.spots.update(biuro.id!, { coffee: cIds[9] })
  const tomek = await db.spots.add({ name: 'U Tomka', icon: '🏡', quick: false, order: 2 })
  const rodzice = await db.spots.add({ name: 'U rodziców', icon: '👪', quick: false, order: 3 })

  // Paczki (numeracja z lukami jak w prawdziwym magazynie)
  const bagsDef = [
    { no: 1, c: 0, w: 250, price: 79, ago: 68, portion: 'whole' },
    { no: 3, c: 1, w: 250, price: 85, ago: 60, portion: 'part' },
    { no: 4, c: 3, w: 100, price: 120, ago: 55, portion: 'whole' },
    { no: 7, c: 2, w: 250, price: 89, ago: 40, portion: 'none' },
    { no: 8, c: 4, w: 200, price: 95, ago: 30, portion: 'whole' },
    { no: 9, c: 5, w: 250, price: 69, ago: 20, portion: 'part' },
    { no: 10, c: 7, w: 250, price: 99, ago: 12, portion: 'none' },
    { no: 11, c: 0, w: 250, price: 82, ago: 5, portion: 'none' }, // ta sama kawa co #001 — ponowny zakup
    { no: 12, c: 8, w: 250, price: 75, ago: 9, portion: 'whole' },
    { no: 14, c: 11, w: 250, price: 72, ago: 3, portion: 'part' },
    { no: 15, c: 10, w: 1000, price: 210, ago: 2, portion: 'part' },
    { no: 16, c: 6, w: 250, price: 59, ago: 1, portion: 'none' },
  ]
  const bagIds: number[] = []
  for (const b of bagsDef) {
    const created = new Date(now - b.ago * day)
    const roast = new Date(created.getTime() - 6 * day).toISOString().slice(0, 10)
    const id = await db.bags.add({
      catalogNo: b.no, coffeeId: cIds[b.c], weightG: b.w, remainingG: b.w, packageFinished: false,
      portionsLeft: 0, portionG: 12, price: b.price, roastDate: roast, createdAt: created.toISOString(),
    })
    bagIds.push(id)
    const pd = new Date(created.getTime() + 2 * day).toISOString()
    if (b.portion === 'whole') await portionBag(id, Math.floor(b.w / 12), 12, true, pd)
    if (b.portion === 'part') await portionBag(id, 10, 12, false, pd)
  }

  // Wypicia
  const at = (d: number, h: number, min: number) => { const x = new Date(now - d * day); x.setHours(h, min, 0, 0); return x }
  for (let d = 70; d >= 0; d--) {
    const date = new Date(now - d * day)
    const wd = (date.getDay() + 6) % 7
    const list: { t: Date; place: 'dom' | 'kawiarnia' | 'biuro' | 'bandzie' | 'inne' }[] = []
    // dom: rano prawie codziennie
    if (rnd() < 0.85) list.push({ t: at(d, 7, Math.floor(rnd() * 50)), place: 'dom' })
    if (wd >= 5 && rnd() < 0.5) list.push({ t: at(d, 15, Math.floor(rnd() * 59)), place: 'dom' })
    // biuro: pn, wt, czw
    if ([0, 1, 3].includes(wd)) for (let i = 0; i < 2 + Math.floor(rnd() * 2); i++) list.push({ t: at(d, 9 + i * 2, Math.floor(rnd() * 59)), place: 'biuro' })
    // kawiarnia
    if (rnd() < 0.45) list.push({ t: at(d, 12 + Math.floor(rnd() * 5), Math.floor(rnd() * 59)), place: 'kawiarnia' })
    // Po Bandzie: śr i pt wieczorem
    if ((wd === 2 || wd === 4) && rnd() < 0.8) list.push({ t: at(d, 19, Math.floor(rnd() * 40)), place: 'bandzie' })
    if (rnd() < 0.14) list.push({ t: at(d, 17, Math.floor(rnd() * 59)), place: 'inne' })

    for (const e of list.sort((a, b) => a.t.getTime() - b.t.getTime())) {
      if (e.t.getTime() > now) continue
      const iso = e.t.toISOString()
      if (e.place === 'dom') {
        const avail = (await db.bags.toArray()).filter((b) => new Date(b.createdAt) <= e.t && (b.portionsLeft > 0 || (!b.packageFinished && b.remainingG >= 12)))
        if (!avail.length) continue
        const b = pick(avail)
        const src = b.portionsLeft > 0 ? 'porcja' : 'paczka'
        const coffeeNotes = COFFEES[cIds.indexOf(b.coffeeId)]?.packageNotes.split(', ') ?? []
        const journal = rnd() < 0.35 ? {
          dose: 12, water: pick([180, 200, 210, 220]), temp: pick([86, 88, 90, 92, 94]), grinder: 'Comandante C40',
          grind: String(pick([18, 20, 22, 24])), time: pick(['1:45', '2:00', '2:15', '2:30']), waterType: pick(['filtrowana', 'Kryniczanka']),
          technique: pick(['inverted, bloom 30 s, wycisk 30 s', 'standard, 2 mieszania, wycisk 20 s', 'inverted, bez bloomu, długi wycisk']),
          rating: 5 + Math.floor(rnd() * 5), acidity: 1 + Math.floor(rnd() * 5), sweetness: 2 + Math.floor(rnd() * 4), body: 1 + Math.floor(rnd() * 5),
          bitterness: 1 + Math.floor(rnd() * 3), finish: 2 + Math.floor(rnd() * 4),
          notes: coffeeNotes.filter(() => rnd() < 0.6),
          nextTime: rnd() < 0.4 ? pick(['drobniej o 2 kliki', 'niższa temperatura', 'dłuższy czas parzenia', 'więcej wody, 1:17']) : undefined,
        } : undefined
        await saveDrink({ date: iso, place: 'dom', bagId: b.id, coffeeId: b.coffeeId, source: src, grams: 12, methodId: rnd() < 0.8 ? m('AeroPress') : m('V60'), journal })
      } else if (e.place === 'kawiarnia') {
        const ci = Math.floor(rnd() * (rnd() < 0.7 ? 2 : CAFES.length))
        const cafeRoasters = CAFES[ci].r
        const options = COFFEES.map((c, i) => ({ c, i })).filter((x) => cafeRoasters.includes(x.c.r))
        const coffee = rnd() < 0.85 && options.length ? pick(options).i : undefined
        await saveDrink({ date: iso, place: 'kawiarnia', cafeId: cafeIds[ci], coffeeId: coffee != null ? cIds[coffee] : undefined, partial: coffee == null ? { countries: rnd() < 0.5 ? ['Brazylia'] : [] } : undefined, methodId: pick([m('V60'), m('V60'), m('Espresso'), m('AeroPress'), m('Chemex'), m('Batch brew')]) })
      } else if (e.place === 'biuro') {
        await saveDrink({ date: iso, place: 'inne', spotId: biuro.id, coffeeId: cIds[9] })
      } else if (e.place === 'bandzie') {
        await saveDrink({ date: iso, place: 'inne', spotId: bandzie.id, noname: true })
      } else {
        const r = rnd()
        if (r < 0.4) await saveDrink({ date: iso, place: 'inne', spotId: tomek, ...(rnd() < 0.6 ? { coffeeId: cIds[2] } : { partial: { countries: [] } }), methodId: m('V60') })
        else if (r < 0.65) await saveDrink({ date: iso, place: 'inne', spotId: rodzice, noname: true })
        else if (r < 0.85) await saveDrink({ date: iso, place: 'inne', partial: { countries: [pick(['Brazylia', 'Kolumbia', 'Etiopia'])] }, note: 'na mieście' })
        else await saveDrink({ date: iso, place: 'inne', noname: true, note: 'stacja paliw' })
      }
    }
  }

  // Najlepszy przepis: najwyżej oceniona próba każdej kawy
  for (const cid of cIds) {
    const js = (await db.drinks.where('coffeeId').equals(cid).toArray()).filter((d) => d.journal?.rating)
    const top = js.sort((x, y) => (y.journal!.rating ?? 0) - (x.journal!.rating ?? 0))[0]
    if (top) await db.drinks.update(top.id!, { journal: { ...top.journal, best: true } })
  }

  // Skończone paczki i poczęstunki
  await finishPackage(bagIds[1], new Date(now - 25 * day).toISOString())
  await finishPackage(bagIds[3], new Date(now - 3 * day).toISOString())
  for (const [bi, ago, note] of [[0, 50, 'Ania'], [2, 33, 'Tomek i Kasia'], [4, 14, 'goście na urodzinach'], [5, 4, 'Michał']] as const) {
    const b = await db.bags.get(bagIds[bi])
    if (b && b.portionsLeft > 0) await treat(b.id!, 'porcja', 1, new Date(now - ago * day).toISOString(), note)
  }
}
