import { describe, expect, it } from 'vitest'
import { box3Vergelijking, type Box3Invoer } from 'rekenkern/utils/box3'
import { legeTegenbewijsVelden, leesTegenbewijs } from '../../components/Box3/tegenbewijsInvoer'

const basis: Box3Invoer = {
  jaar: 2027, fiscaalPartner: false, banktegoeden: 80_000,
  beleggingen: 120_000, overigeBezittingen: 0, schulden: 0,
}
const leeg = legeTegenbewijsVelden()
const direct = (werkelijkZelf: string, aan = true) =>
  box3Vergelijking(basis, leesTegenbewijs(aan, 'zelf', { ...leeg, werkelijkZelf }))
const details = (velden = leeg) =>
  box3Vergelijking(basis, leesTegenbewijs(true, 'uitrekenen', velden))

describe('Box 3 tegenbewijsinvoer', () => {
  it('aanvinken zonder ingevulde gegevens gebruikt geen voorbeeldrendement', () => {
    expect(leesTegenbewijs(true, 'uitrekenen', leeg)).toBeNull()
    expect(details().belasting).toBe(2180)
    expect(direct('').belasting).toBe(2180)
  })
  it('direct bedrag: expliciet nul, verlies, geldig positief en hoger rendement', () => {
    expect(direct('0').belasting).toBe(0)
    expect(direct('-500').belasting).toBe(0)
    expect(direct('2.000').belasting).toBe(720)
    expect(direct('10.000').belasting).toBe(2180)
  })
  it('wissen, onleesbaar, half ingevoerd of buiten bereik is geen nul', () => {
    for (const raw of ['', '-', 'abc', '1e5', '100.000.001']) {
      expect(leesTegenbewijs(true, 'zelf', { ...leeg, werkelijkZelf: raw })).toBeNull()
      expect(direct(raw).belasting).toBe(2180)
    }
    expect(direct('2.000', false).belasting).toBe(2180)
  })
  it('detailmodus wacht op beide standen, ook wanneer de stand nul is', () => {
    expect(details({ ...leeg, waardeBegin: '200.000' }).belasting).toBe(2180)
    expect(details({ ...leeg, waardeEind: '200.000' }).belasting).toBe(2180)
    expect(details({ ...leeg, waardeBegin: '0', waardeEind: '0' }).belasting).toBe(0)
    const geldig = { ...leeg, waardeBegin: '200.000', waardeEind: '200.000', reguliereVoordelen: '2.000' }
    expect(details(geldig).belasting).toBe(720)
    expect(details({ ...geldig, waardeEind: '' }).belasting).toBe(2180)
    expect(details({ ...geldig, reguliereVoordelen: 'abc' }).belasting).toBe(2180)
    expect(details({ ...geldig, waardeEind: 'abc' }).belasting).toBe(2180)
    expect(details({ ...geldig, aankopen: '-1' }).belasting).toBe(2180)
  })
  it('nieuw jaar krijgt lege tegenbewijsvelden, niet het vorige rendement', () => {
    const resultaat = box3Vergelijking({ ...basis, jaar: 2026 }, leesTegenbewijs(true, 'zelf', legeTegenbewijsVelden()))
    expect(resultaat.belasting).toBe(2081)
  })
})
