// Bron: Belastingdienst, voorlopige aanslag 2027, vijf rekenvoorbeelden (23-12-2026).
// https://www.belastingdienst.nl/wps/wcm/connect/nl/box-3/content/berekening-box-3-inkomen-2027
// De rekenkern volgt de bestaande, door Hendrik gekozen afronding in het voordeel
// van de belastingplichtige. In voorbeeld 3 wijkt de laatste afronding € 1 af
// van de webpagina (13.647 × 36% = 4.912,92). De groene vrijstelling is niet
// ingebouwd; voorbeeld 5 gebruikt daarom de waarde ná die vrijstelling.
import { describe, expect, it } from 'vitest'
import { box3Forfait, type Box3Invoer } from 'rekenkern/utils/box3'

const basis: Box3Invoer = {
  jaar: 2027, fiscaalPartner: false, banktegoeden: 150000,
  beleggingen: 0, overigeBezittingen: 0, schulden: 0,
}
const gemengd = { beleggingen: 75000, overigeBezittingen: 200000, schulden: 100000 }

describe('Box 3 2027: voorlopige aanslag', () => {
  it('spaargeld, alleenstaand en partners', () => {
    expect(box3Forfait(basis).belasting).toBe(410)
    expect(box3Forfait({...basis, fiscaalPartner: true}).belasting).toBe(132)
  })
  it('gemengd vermogen, alleenstaand (afrondingsverschil documenteren)', () => {
    const r = box3Forfait({...basis, ...gemengd})
    expect(r.aftrekbareSchulden).toBe(96100)
    expect(r.voordeel).toBe(13647)
    expect(r.belasting).toBe(4912)
  })
  it('gemengd vermogen, partners', () => {
    const r = box3Forfait({...basis, ...gemengd, fiscaalPartner: true})
    expect(r.aftrekbareSchulden).toBe(92200)
    expect(r.belasting).toBe(3860)
  })
  it('alle grondslag bij één partner, groene vrijstelling vooraf toegepast', () => {
    const r = box3Forfait({...basis, fiscaalPartner: true, banktegoeden: 5000, beleggingen: 149600,
      overigeBezittingen: 250000, verdelingPersoon1: 1})
    expect(r.belasting).toBe(6458)
  })
})
