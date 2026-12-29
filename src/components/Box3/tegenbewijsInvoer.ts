import { parseBedrag, formatBedrag } from 'rekenkern/utils/bedrag'
import type { WerkelijkRendementInvoer } from 'rekenkern/utils/box3'

export type TegenbewijsModus = 'uitrekenen' | 'zelf'
const MAX = 100_000_000

export function tegenbewijsBedrag(raw: string, negatief = false) {
  const r = parseBedrag(raw)
  if (r.waarde === null) return r
  const min = negatief ? -MAX : 0
  if (!Number.isFinite(r.waarde) || r.waarde < min || r.waarde > MAX) {
    return { waarde: null, fout: `Vul een bedrag tussen ${formatBedrag(min)} en ${formatBedrag(MAX)} in.` }
  }
  return r
}

// Geen voorbeeldbedragen: twee expliciete vermogensstanden zijn nodig.
// Voor de overige posten staat standaard zichtbaar nul; wissen is niet nul.
export function legeTegenbewijsVelden() {
  return {
    werkelijkZelf: '', reguliereVoordelen: '0', waardeBegin: '', waardeEind: '',
    aankopen: '0', verkopen: '0', renteSchulden: '0',
  }
}

export type TegenbewijsVelden = ReturnType<typeof legeTegenbewijsVelden>
export type TegenbewijsVeld = keyof TegenbewijsVelden

export function leesTegenbewijs(aan: boolean, modus: TegenbewijsModus, velden: TegenbewijsVelden):
  WerkelijkRendementInvoer | { bedrag: number } | null {
  if (!aan) return null
  if (modus === 'zelf') {
    const { waarde } = tegenbewijsBedrag(velden.werkelijkZelf, true)
    return waarde === null ? null : { bedrag: waarde }
  }

  const reguliereVoordelen = tegenbewijsBedrag(velden.reguliereVoordelen).waarde
  const waardeBegin = tegenbewijsBedrag(velden.waardeBegin, true).waarde
  const waardeEind = tegenbewijsBedrag(velden.waardeEind, true).waarde
  const aankopen = tegenbewijsBedrag(velden.aankopen).waarde
  const verkopen = tegenbewijsBedrag(velden.verkopen).waarde
  const renteSchulden = tegenbewijsBedrag(velden.renteSchulden).waarde
  if (reguliereVoordelen === null || waardeBegin === null || waardeEind === null ||
      aankopen === null || verkopen === null || renteSchulden === null) return null
  return { reguliereVoordelen, waardeBegin, waardeEind, aankopen, verkopen, renteSchulden }
}
