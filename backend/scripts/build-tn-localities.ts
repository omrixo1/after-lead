/**
 * Builds packages/shared/src/tn-localities-data.ts — the localities (with code postal) of every délégation of our reference
 * list (TN_DELEGATIONS), for the address search of the confirmation screen. Offline, no database.
 *
 * Sources:
 *   - La Poste Tunisienne codes postaux (gouvernorat ; délégation ; localité ; code postal), community transcription
 *     of poste.tn/codes.php: https://github.com/TangoRythm/Tunisia-Geodata-API (zipcodes.csv)
 *   - Arabic names of the sectors (imadas): open-admin-data/tunisia-administrative-divisions (CC BY 4.0, same source
 *     as TN_DELEGATIONS): https://github.com/open-admin-data/tunisia-administrative-divisions (data/all-sector.json)
 *
 *   npx ts-node --transpile-only --compiler-options '{"module":"CommonJS"}' scripts/build-tn-localities.ts [--from=/tmp]
 *
 * With --from, reads tn-zip.csv and tn-sector.json from that folder instead of downloading them.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { TN_DELEGATIONS, canonicalGovernorate, matchDelegation } from '@afterlead/shared'

import { geoSkeleton, geoTokens } from '@afterlead/shared'

const ZIP_URL = 'https://raw.githubusercontent.com/TangoRythm/Tunisia-Geodata-API/master/zipcodes.csv'
const SECTOR_URL =
  'https://raw.githubusercontent.com/open-admin-data/tunisia-administrative-divisions/master/data/all-sector.json'

/** La Poste spellings of délégations that differ from the reference list beyond accents (gouvernorat → name → ours). */
const POSTE_DELEGATIONS: Record<string, Record<string, string>> = {
  Ariana: { 'Kalaat Landlous': 'Kalaat El Andalous' },
  'Ben Arous': { 'Bou Mhel El Bassatine': 'Boumhel', 'Hammam Chatt': 'Hammam Chott', Mohamadia: "M'Hamdia" },
  Bizerte: { Ghezala: 'Ghazala' },
  Gabès: { Ghannouche: 'Ghannouch', 'Nouvelle Matmata': 'Matmata Nouvelle' },
  Gafsa: { 'El Guettar': 'Guetar', Moulares: 'Oum Larais', Sned: 'Sened' },
  Jendouba: { 'Balta Bou Aouene': 'Balta Bou Aouane', 'Bou Salem': 'Bousalem', Jendouba: 'Jendouba Sud' },
  Kairouan: { 'Bou Hajla': 'Bouhajla', Cherarda: 'Chrarda', 'El Ala': 'Alaa' },
  Kasserine: {
    'Ezzouhour  (Kasserine)': 'Ezzouhour',
    Haidra: 'Hidra',
    'Hassi El Frid': 'Hassi El Ferid',
    Jediliane: 'Jedeliane',
    'Mejel Bel Abbes': 'Majel Belabbes',
  },
  Kébili: { 'Souk El Ahad': 'Souk El Ahed' },
  'Le Kef': { 'Kalaa El Khasba': 'Kalaa Khesba', 'Kalaat Sinane': 'Kalaat Senan', 'Le Sers': 'Es Sers', Touiref: 'Nebeur' },
  Mahdia: {
    'Bou Merdes': 'Boumerdès',
    'Ksour Essaf': 'Ksour Essef',
    'Ouled Chamakh': 'Ouled Chamekh',
    'Sidi Alouene': 'Sidi Alouane',
  },
  Manouba: { Mannouba: 'Manouba' },
  Médenine: { Ajim: 'Djerba Ajim', 'Houmet Essouk': 'Houmt Souk', Midoun: 'Djerba Midoun' },
  Monastir: { Jemmal: 'Jammel', 'Ksar Helal': 'Ksar Hellal', 'Sayada Lamta Bou Hajar': 'Sayada-Lamta-Bou Hjar' },
  Nabeul: { 'Dar Chaabane Elfehri': 'Dar Chaabane El Fehri', 'Hammam El Ghezaz': 'Hammam Ghezaz' },
  Sfax: { Esskhira: 'Skhira', Kerkenah: 'Kerkennah', Mahras: 'Mahres' },
  'Sidi Bouzid': {
    'Ben Oun': 'Sidi Ali Ben Aoun',
    'Bir El Haffey': 'Bir El Hfay',
    Cebbala: 'Sabalat Ouled Asker',
    Jilma: 'Jelma',
    Maknassy: 'Meknassi',
    Mezzouna: 'Mazzouna',
  },
  Siliana: { 'Bou Arada': 'Bouarada', 'El Aroussa': 'Laroussa', Rohia: 'Rouhia', 'Sidi Bou Rouis': 'Bourouis' },
  Sousse: { 'Bou Ficha': 'Bouficha', 'Kalaa El Kebira': 'Kalaa Kebira', 'Kalaa Essghira': 'Kalaa Sghira' },
  Tataouine: { Dhehiba: 'Dhiba', Smar: 'Samar' },
  Tozeur: { Hezoua: 'Hazoua', Tameghza: 'Tamaghza' },
  Tunis: {
    'El Kabbaria': 'Kabaria',
    'El Ouerdia': 'El Ouardia',
    Essijoumi: 'Sijoumi',
    Ettahrir: 'El Tahrir',
    'Ezzouhour  (Tunis)': 'Ezzouhour',
  },
  Zaghouan: { 'Bir Mcherga': 'Bir Mchergua', Ennadhour: 'Nadhour', 'Hammam Zriba': 'Zriba', Saouef: 'Saouaf' },
}

type Sector = {
  name: { local: string; en: string }
  parent: { name: { en: string } }
  ancestors: Array<{ level: number; name: { en: string } }>
}

const key = (name: string) => geoTokens(name).map(geoSkeleton).join(' ')

function arg(name: string): string | null {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : null
}

async function load(url: string, file: string): Promise<string> {
  const dir = arg('from')
  if (dir) return readFileSync(join(dir, file), 'utf8')
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  return res.text()
}

async function main() {
  const csv = await load(ZIP_URL, 'tn-zip.csv')
  const sectors = JSON.parse(await load(SECTOR_URL, 'tn-sector.json')) as Sector[]

  type Loc = { name: string; zip: string | null; ar: string | null }
  const byDelegation = new Map<string, Map<string, Loc>>()
  const slot = (gov: string, del: string) => {
    const k = `${gov}|${del}`
    let m = byDelegation.get(k)
    if (!m) byDelegation.set(k, (m = new Map()))
    return m
  }
  for (const gov of Object.keys(TN_DELEGATIONS)) for (const [del] of TN_DELEGATIONS[gov]) slot(gov, del)

  // Sectors (imadas) by gouvernorat, to place La Poste localities whose délégation is not in our list.
  const sectorsByGov = new Map<string, Array<{ key: string; delegation: string; en: string; ar: string }>>()
  for (const s of sectors) {
    const gov = canonicalGovernorate(s.ancestors.find((a) => a.level === 2)?.name.en)
    const del = gov ? matchDelegation(gov, s.parent.name.en) : null
    if (!gov || !del) continue
    const list = sectorsByGov.get(gov) ?? []
    list.push({ key: key(s.name.en), delegation: del.name, en: s.name.en, ar: s.name.local })
    sectorsByGov.set(gov, list)
  }

  const skipped = new Map<string, number>()
  for (const line of csv.trim().split(/\r?\n/)) {
    const [g, d, l, z] = line.split(';').map((x) => x.trim())
    const gov = canonicalGovernorate(g)
    if (!gov || !l) continue
    const fixed = POSTE_DELEGATIONS[gov]?.[d]
    let del = (fixed ? matchDelegation(gov, fixed) : matchDelegation(gov, d))?.name ?? null
    // Délégations split or renamed since La Poste's list (Douz, Sfax Est, Touiref): the sector of the same name says.
    if (!del) del = sectorsByGov.get(gov)?.find((s) => s.key === key(l))?.delegation ?? null
    if (!del) {
      skipped.set(`${gov} / ${d}`, (skipped.get(`${gov} / ${d}`) ?? 0) + 1)
      continue
    }
    const zip = /^\d{4}$/.test(z ?? '') ? z : null
    const m = slot(gov, del)
    const k = `${key(l)}|${zip ?? ''}`
    if (!m.has(k)) m.set(k, { name: l, zip, ar: null })
  }

  // Arabic names from the sectors; sectors La Poste does not list are added without a code postal.
  let withAr = 0
  let sectorOnly = 0
  for (const [gov, list] of sectorsByGov) {
    for (const s of list) {
      const m = slot(gov, s.delegation)
      const same = [...m.values()].filter((loc) => key(loc.name) === s.key)
      if (same.length) {
        for (const loc of same) {
          if (!loc.ar) {
            loc.ar = s.ar
            withAr += 1
          }
        }
      } else {
        m.set(`${s.key}|`, { name: s.en, zip: null, ar: s.ar })
        sectorOnly += 1
      }
    }
  }

  const lines: string[] = []
  let total = 0
  for (const [k, m] of [...byDelegation].sort(([a], [b]) => a.localeCompare(b, 'fr'))) {
    const rows = [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr') || (a.zip ?? '').localeCompare(b.zip ?? ''))
    total += rows.length
    const cells = rows.map((r) => JSON.stringify(r.ar ? [r.name, r.zip, r.ar] : [r.name, r.zip]))
    lines.push(`  ${JSON.stringify(k)}: [${cells.join(', ')}],`)
  }

  const out = `// Generated by backend/scripts/build-tn-localities.ts — do not edit by hand.
/**
 * Localities of every délégation of TN_DELEGATIONS (key « Gouvernorat|Délégation »): [name, code postal | null, arabic?].
 * Codes postaux: La Poste Tunisienne (poste.tn/codes.php), transcription https://github.com/TangoRythm/Tunisia-Geodata-API.
 * Arabic names / sectors: open-admin-data/tunisia-administrative-divisions (CC BY 4.0).
 * ${total} localities.
 */
export const TN_LOCALITIES: Readonly<Record<string, ReadonlyArray<readonly [name: string, zip: string | null, ar?: string]>>> = {
${lines.join('\n')}
}
`
  writeFileSync(join(__dirname, '../../packages/shared/src/tn-localities-data.ts'), out)
  console.log(`localities: ${total} (arabic names: ${withAr}, sectors without code postal: ${sectorOnly})`)
  if (skipped.size) console.log('skipped (délégation not found):', Object.fromEntries(skipped))
}

void main()
