import { TN_DELEGATIONS, matchDelegation } from '@afterlead/shared'

import { geoIndex, guessDeliveryZone, searchDelegations, searchGeo, type GeoPlace } from './geo-search'
import { TN_LOCALITIES } from './tn-localities-data'

const label = (p: GeoPlace) => [p.locality, p.delegation, p.governorate, p.zip].filter(Boolean).join(' · ')

describe('geo search', () => {
  beforeAll(() => geoIndex())

  it('every locality belongs to a délégation of the reference list, with a 4-digit code postal or none', () => {
    for (const key of Object.keys(TN_LOCALITIES)) {
      const [gov, del] = key.split('|')
      expect(matchDelegation(gov, del)?.name).toBe(del)
      for (const [, zip] of TN_LOCALITIES[key]) if (zip !== null) expect(zip).toMatch(/^\d{4}$/)
    }
    const delegations = Object.values(TN_DELEGATIONS).reduce((n, l) => n + l.length, 0)
    expect(Object.keys(TN_LOCALITIES)).toHaveLength(delegations)
  })

  it('spelling variants meet: menzah / manzah / المنزه', () => {
    expect(label(searchGeo('manzah 6')[0])).toBe('El Menzah 6 · Ariana Médina · Ariana · 2091')
    expect(label(searchGeo('menzah 6')[0])).toBe('El Menzah 6 · Ariana Médina · Ariana · 2091')
    const ar = searchGeo('المنزه').map((p) => p.delegation)
    expect(ar).toContain('El Menzah')
    expect(searchGeo('menzah')[0]).toMatchObject({ kind: 'delegation', delegation: 'El Menzah', governorate: 'Tunis' })
  })

  it('glued and colloquial forms: bnarous, msaken, jerba, sidi bousaid, berges du lac', () => {
    expect(searchGeo('bnarous')[0]).toMatchObject({ kind: 'governorate', governorate: 'Ben Arous' })
    expect(searchGeo('msaken')[0]).toMatchObject({ delegation: "M'Saken", governorate: 'Sousse' })
    expect(searchGeo('jerba').slice(0, 3).map((p) => p.delegation)).toEqual(
      expect.arrayContaining(['Djerba Ajim', 'Djerba Midoun']),
    )
    expect(searchGeo('jerba')[0].governorate).toBe('Médenine')
    expect(searchGeo('sidi bousaid')[0]).toMatchObject({ locality: 'Sidi Bou Said', delegation: 'Carthage' })
    expect(label(searchGeo('berges du lac')[0])).toBe('Berge Du Lac · La Marsa · Tunis · 1053')
    expect(searchGeo('ariana ville')[0]).toMatchObject({ kind: 'delegation', delegation: 'Ariana Médina' })
  })

  it('an exact word beats a look-alike (la marsa ≠ Meraissa)', () => {
    const top = searchGeo('la marsa').slice(0, 3)
    expect(top[0]).toMatchObject({ kind: 'delegation', delegation: 'La Marsa' })
    expect(top.every((p) => p.delegation === 'La Marsa')).toBe(true)
  })

  it('a code postal lists its localités', () => {
    const r = searchGeo('2091')
    expect(r.length).toBeGreaterThan(0)
    expect(r.every((p) => p.zip === '2091')).toBe(true)
  })

  it('every word must match while typing; 8 results at most', () => {
    expect(searchGeo('menzah zzzz')).toEqual([])
    expect(searchGeo('cite')).toHaveLength(8)
    expect(searchGeo('')).toEqual([])
  })

  it('guess: the most specific place named in the customer text comes first', () => {
    expect(label(searchGeo('Tunis, menzah 6 près de la pharmacie', { mode: 'guess' })[0])).toBe(
      'El Menzah 6 · Ariana Médina · Ariana · 2091',
    )
    expect(searchGeo('sousse sahloul', { mode: 'guess' })[0]).toMatchObject({ locality: 'Sahloul', delegation: 'Sousse Jaouhara' })
    expect(searchGeo('ariana cité ennasr 2 rue 7', { mode: 'guess' })[0]).toMatchObject({
      locality: 'Cite Ennasr 2',
      governorate: 'Ariana',
    })
    expect(searchGeo('بن عروس المروج 4', { mode: 'guess' })[0]).toMatchObject({ delegation: 'El Mourouj', governorate: 'Ben Arous' })
    expect(searchGeo('2ème étage, près de la pharmacie', { mode: 'guess' })).toEqual([])
  })

  it('guessDeliveryZone prefills only a confident gouvernorat + délégation', () => {
    expect(guessDeliveryZone('Tunis, menzah 6 près de la pharmacie')).toEqual({
      governorate: 'Ariana',
      delegation: 'Ariana Médina',
    })
    expect(guessDeliveryZone('Sidi Bouzid Est')).toEqual({ governorate: 'Sidi Bouzid', delegation: 'Sidi Bouzid Est' })
    expect(guessDeliveryZone('ezzouhour')).toBeNull()
    expect(guessDeliveryZone('tunis')).toBeNull()
    expect(guessDeliveryZone('cité 2')).toBeNull()
    expect(guessDeliveryZone('Test, Béja')).toBeNull()
    expect(guessDeliveryZone('Béja')).toBeNull()
  })

  it('matches Arabic délégation names and Latin transliterations, and never defaults a délégation', () => {
    const samples: Array<[string, { governorate: string; delegation: string } | null]> = [
      ['سليمان', { governorate: 'Nabeul', delegation: 'Soliman' }],
      ['نابل سليمان', { governorate: 'Nabeul', delegation: 'Soliman' }],
      ['سليمان نابل', { governorate: 'Nabeul', delegation: 'Soliman' }],
      ['Slimane', { governorate: 'Nabeul', delegation: 'Soliman' }],
      ['Soliman', { governorate: 'Nabeul', delegation: 'Soliman' }],
      ['Nabeul Slimane', { governorate: 'Nabeul', delegation: 'Soliman' }],
      ['الحمامات', { governorate: 'Nabeul', delegation: 'Hammamet' }],
      ['قرمبالية', { governorate: 'Nabeul', delegation: 'Grombalia' }],
      ['Hammamet près de la plage', { governorate: 'Nabeul', delegation: 'Hammamet' }],
      ['نابل', null],
    ]
    expect(samples).toHaveLength(10)
    for (const [text, expected] of samples) expect(guessDeliveryZone(text)).toEqual(expected)
    expect(guessDeliveryZone('سليمان قرب السوق', { governorate: 'Nabeul' })).toEqual({
      governorate: 'Nabeul',
      delegation: 'Soliman',
    })
    expect(guessDeliveryZone('près de la pharmacie', { governorate: 'Nabeul' })).toBeNull()
    expect(guessDeliveryZone('سليمان', { governorate: 'Tunis' })).toBeNull()
  })

  it('never prefills a gouvernorat that contradicts a gouvernorat named in the customer text', () => {
    expect(guessDeliveryZone('Test, Béja')).toBeNull()
    expect(guessDeliveryZone('Béja, Sidi Bouzid Est')).toBeNull()
    expect(guessDeliveryZone('Sidi Bouzid Est')).toEqual({
      governorate: 'Sidi Bouzid',
      delegation: 'Sidi Bouzid Est',
    })
  })

  it('searchDelegations matches aliases and localité names, and can filter by gouvernorat', () => {
    expect(searchDelegations('manzah')[0]).toMatchObject({ name: 'El Menzah', governorate: 'Tunis' })
    expect(searchDelegations('marsa safsaf')[0]).toMatchObject({ name: 'La Marsa', governorate: 'Tunis' })
    expect(searchDelegations('menzah', { governorate: 'Tunis' }).every((d) => d.governorate === 'Tunis')).toBe(true)
    expect(searchDelegations('', { limit: 24 })).toHaveLength(24)
    expect(searchDelegations('', { governorate: 'Tunis' }).length).toBeGreaterThan(12)
  })

  it('answers in well under 100 ms once the index is built', () => {
    const queries = ['menzah', 'bnarous', 'المنزه', 'cite ennasr 2', 'Tunis, menzah 6 près de la pharmacie', '2080']
    const run = () => {
      const t0 = performance.now()
      for (let i = 0; i < 10; i++) for (const q of queries) searchGeo(q, { mode: i % 2 ? 'guess' : 'typed' })
      return (performance.now() - t0) / (10 * queries.length)
    }
    run()
    const median = [run(), run(), run()].sort((a, b) => a - b)[1]
    expect(median).toBeLessThan(50)
  })
})
