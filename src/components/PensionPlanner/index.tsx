import { useState, useCallback, useEffect, useRef } from 'react'
import { RefreshCw, ChevronDown } from 'lucide-react'
import type { PensionInputs, PensionResult, BerekeningsSet } from 'rekenkern/types/index'
import { calculatePension, controleerLeeftijden } from 'rekenkern/utils/pensionCalc'
import { runMonteCarlo } from 'rekenkern/utils/monteCarlo'
import { MODEL_VERSIE, PARAMETER_JAAR } from 'rekenkern/config/modelVersie'
import { box3DrukAfgerond } from 'rekenkern/utils/box3'
import { AOW_NETTO } from 'rekenkern/utils/pensionCalc'
import { RISICOPROFIELEN } from 'rekenkern/config/risicoprofielen'
import { GEEN_SCENARIO, heeftScenario, pasScenarioToe } from 'rekenkern/utils/scenarios'
import type { Scenarios } from 'rekenkern/utils/scenarios'
import { InputPanel } from './InputPanel'
import { ResultsPanel } from './ResultsPanel'
import { ScenarioPanel } from './ScenarioPanel'

// Startwaarden: een gangbare werknemer die op 62 wil stoppen (besluit Hendrik 16 december 2026).
// Gelijk aan de startwaarden van de planner op akkordvermogen.nl, zodat beide sites hetzelfde laten zien.
const DEFAULT_INPUTS: PensionInputs = {
  currentAge: 40,
  retirementAge: 62,
  lifeExpectancy: 90,
  currentCapital: 100000,
  monthlyContribution: 500,
  contributionFrequency: 'maandelijks',
  // Uit het profiel dat hieronder als riskProfile staat, niet als losse getallen:
  // die liepen anders uit de pas zodra de profielen in de fiscale bron veranderen.
  returnBeforeRetirement: RISICOPROFIELEN.neutraal.rendementVoor,
  returnAfterRetirement: RISICOPROFIELEN.neutraal.rendementNa,
  inflation: 3.0,
  // Kosten standaard nul: die hangen af van het product en zijn niet uit de invoer
  // af te leiden. De gebruiker vult ze zelf in; het scherm zegt erbij dat de
  // uitkomst zonder kosten gunstiger uitvalt dan in werkelijkheid.
  kostenPct: 0,
  // Vermogensbelasting standaard op de schatting die bij het beginvermogen hoort,
  // en die blijft meebewegen zolang de gebruiker het veld niet zelf aanpast. Een
  // vast getal kan hier niet kloppen: de druk loopt op met de omvang van het
  // vermogen (audit 7 september 2026, bevinding 10; besluit Hendrik 8 september).
  vermogensbelastingPct: box3DrukAfgerond(100000, 'alleenstaand'),
  vermogensbelastingHandmatig: false,
  currentIncome: 80000,
  currentIncomeType: 'bruto',
  desiredRetirementIncome: 3500,
  // Netto als standaard: mensen weten wat ze netto uitgeven (besluit Hendrik 16 december 2026).
  desiredRetirementIncomeType: 'netto',
  woonsituatie: 'alleenstaand',
  aowMaandBedragNetto: AOW_NETTO.alleenstaand,  // uit de fiscale config
  aowStartAge: 67,
  // Standaard aan: de SVB keert het vakantiegeld in mei apart uit, dus het
  // maandbedrag op iemands overzicht is exclusief.
  aowVakantiegeld: true,
  // Partner staat uit: dan is de uitkomst exact gelijk aan die van vóór het
  // partnermodel, en verschuift er geen enkele golden-waarde om die reden.
  partner: {
    actief: false,
    leeftijd: 40,
    aowMaandBedragNetto: AOW_NETTO.samenwonend,
    aowStartAge: 67,
    employerPension: 0,
    employerPensionStartAge: 67,
    employerPensionIndexatie: 'meestijgend',
  },
  employerPension: 1500,
  employerPensionStartAge: 67,
  // Werkgeverspensioen standaard meestijgend: dat was het gedrag vóór deze keuze
  // bestond, en of een regeling indexeert verschilt per fonds. Een lijfrente is
  // vrijwel altijd een vast afgesproken bedrag, dus die start op vast (review
  // 22 september 2026, bevinding 4).
  employerPensionIndexatie: 'meestijgend',
  lijfrenteUitkering: 0,
  lijfrenteStartAge: 67,
  lijfrenteSoort: 'levenslang',
  // Alleen van betekenis bij een tijdelijke uitkering; bij levenslang loopt ze
  // door tot de planningshorizon.
  lijfrenteEindLeeftijd: 87,
  lijfrenteIndexatie: 'vast',
  lifeEvents: [],
  volatilityPre: RISICOPROFIELEN.neutraal.volatiliteitVoor,
  volatilityPost: RISICOPROFIELEN.neutraal.volatiliteitNa,
  riskProfile: 'neutraal',
  useCustomReturns: false,
}

interface Props {
  clientName: string
  onCloseSession: () => void
}

export function PensionPlanner({ clientName, onCloseSession }: Props) {
  const [inputs, setInputs] = useState<PensionInputs>(DEFAULT_INPUTS)
  // Eén afgeronde berekening, vastgelegd op het moment van rekenen: invoer,
  // deterministisch resultaat, simulatie, peildatum en modelversie bij elkaar. De
  // export leest uitsluitend hieruit, zodat een rapport nooit nieuwe invoer met
  // een oude simulatie kan mengen (audit 7 september 2026, bevinding 6).
  const [berekening, setBerekening] = useState<BerekeningsSet | null>(null)
  // Het resultaat blijft in beeld staan na een invoerwijziging (was: setMc(null),
  // waardoor de grafiek en beide meters meteen verdwenen). mcStale markeert dat
  // het getoonde resultaat niet meer bij de huidige invoer hoort, zonder het weg
  // te halen — precies "wat als ik twee jaar later stop" moet je kunnen navragen
  // zonder eerst je uitkomst kwijt te raken.
  const [mcStale, setMcStale] = useState(false)
  const [isCalculating, setIsCalculating] = useState(false)
  const [calculationError, setCalculationError] = useState(false)
  const [scenarios, setScenarios] = useState<Scenarios>(GEEN_SCENARIO)

  // Scroll-aanwijzing: hangt vast aan de onderkant van het zichtbare vlak
  // (niet aan een vaste plek in de inhoud) zodat hij op elke schermhoogte
  // meteen zichtbaar is bij het laden — een pijltje verderop in de inhoud
  // bleek op een groot scherm met minder browserchrome-ruimte al buiten
  // beeld te vallen, waardoor je 'm nooit zag zonder al gescrold te hebben.
  // Verdwijnt zodra je zelf ook maar iets scrolt, zodat hij niet aanvoelt
  // als een vastzittend element dat je scrollen negeert.
  const scrollAreaRef = useRef<HTMLDivElement>(null)
  const [showScrollHint, setShowScrollHint] = useState(false)

  useEffect(() => {
    const area = scrollAreaRef.current
    if (!area) return

    const checkScroll = () => {
      const hasOverflow = area.scrollHeight - area.clientHeight > 8
      setShowScrollHint(hasOverflow && area.scrollTop <= 4)
    }

    checkScroll()
    area.addEventListener('scroll', checkScroll)
    const ro = new ResizeObserver(checkScroll)
    ro.observe(area)
    if (area.firstElementChild) ro.observe(area.firstElementChild)
    return () => {
      area.removeEventListener('scroll', checkScroll)
      ro.disconnect()
    }
  }, [])

  // Elk leeftijdveld toont en onthoudt precies wat je instelt, zonder een ander
  // veld te corrigeren. Eerder werd retirementAge/lifeExpectancy hier automatisch
  // opgehoogd zodra currentAge/retirementAge die inhaalde, waardoor een schuifje
  // zichtbaar "vanzelf" meebewoog met een ander schuifje — expliciet ongewenst.
  //
  // Een combinatie die zichzelf tegenspreekt levert nu wél een melding op. Tot
  // september 2026 niet: de Math.max()-begrenzingen in pensionCalc.ts en
  // monteCarlo.ts vingen dat stilzwijgend op, maar niet op dezelfde manier. Bij
  // huidige leeftijd 70, stoppen op 60 en eindleeftijd 65 liep de ene kern vanaf
  // leeftijd 60 door terwijl de andere nul jaren doorliep en 100% slagingskans
  // meldde (audit 7 september 2026, bevinding 3). De schuifjes blijven zelfstandig
  // bedienbaar; alleen de uitkomst wordt tegengehouden zolang ze niets betekent.
  const handleChange = useCallback((updates: Partial<PensionInputs>) => {
    setInputs(prev => ({ ...prev, ...updates }))
    setMcStale(mcPrev => mcPrev || true)
  }, [])

  // Zolang box 3 per jaar wordt uitgerekend, houdt dit veld de schatting bij het
  // opgegeven vermogen vast. Het percentage doet dan niets in de berekening, maar
  // het staat wél klaar met een zinnig getal voor wie overschakelt naar "ik vul
  // zelf een percentage in". Zonder dit begint dat veld op een waarde die bij een
  // heel ander vermogen hoorde.
  useEffect(() => {
    if (inputs.vermogensbelastingHandmatig) return
    const schatting = box3DrukAfgerond(inputs.currentCapital, inputs.woonsituatie)
    if (schatting !== inputs.vermogensbelastingPct) {
      setInputs(prev => ({ ...prev, vermogensbelastingPct: schatting }))
      setMcStale(true)
    }
  }, [inputs.currentCapital, inputs.woonsituatie, inputs.vermogensbelastingHandmatig, inputs.vermogensbelastingPct])

  const leeftijden = controleerLeeftijden(inputs.currentAge, inputs.retirementAge, inputs.lifeExpectancy)
  const isGeldig = leeftijden.errors.length === 0

  // Scenario's veranderen alleen de invoer die de rekenkernen krijgen. Het invoerpaneel
  // blijft de eigen invoer tonen; de uitkomst rekent met de aangepaste invoer, en
  // daarnaast staat ter vergelijking dezelfde berekening zonder scenario.
  const scenarioActief = heeftScenario(scenarios)
  const rekenInputs = pasScenarioToe(inputs, scenarios)

  // Bij een ongeldige combinatie wordt er niet gerekend. Een uitkomst tonen die
  // op een onmogelijke aanname rust is in het Wft-domein erger dan geen uitkomst.
  const result: PensionResult | null = isGeldig ? calculatePension(rekenInputs) : null
  const basisResult: PensionResult | null = isGeldig && scenarioActief ? calculatePension(inputs) : null

  const handleScenarios = useCallback((s: Scenarios) => {
    setScenarios(s)
    setMcStale(true)
  }, [])

  const handleRunMonteCarlo = useCallback(() => {
    // Zicht op of bezoekers de tool daadwerkelijk gebruiken, niet alleen de
    // pagina bezoeken (Vercel Web Analytics gaf tot nu toe alleen dat laatste).
    if (!isGeldig) return
    window.siteMeting?.toolAttempt('fo-planner')
    setCalculationError(false)
    setIsCalculating(true)
    setTimeout(() => {
      // Beide kernen in één keer, op dezelfde invoer. Het deterministische
      // resultaat wordt hier apart berekend en niet uit de live `result`
      // overgenomen: die hoort bij wat er nú op het scherm staat, en dat is
      // precies wat er in de export niet door elkaar mag lopen.
      try {
      const metScenario = pasScenarioToe(inputs, scenarios)
      setBerekening({
        inputs: metScenario,
        result: calculatePension(metScenario),
        mc: runMonteCarlo(metScenario),
        scenarios,
        // Met een scenario ook de basis doorrekenen, zodat de vergelijking op het
        // scherm en in de export uit dezelfde afgeronde berekening komt.
        basis: heeftScenario(scenarios)
          ? { inputs, result: calculatePension(inputs), mc: runMonteCarlo(inputs) }
          : null,
        peildatum: new Date().toISOString(),
        modelVersie: MODEL_VERSIE,
        parameterJaar: PARAMETER_JAAR,
      })
      setMcStale(false)
      window.siteMeting?.toolResult('fo-planner', true)
      } catch {
        window.siteMeting?.toolResult('fo-planner', false)
        setCalculationError(true)
        return
      } finally {
        setIsCalculating(false)
      }
      // Op mobiel staat de invoerkolom boven de resultaten (gestapelde layout
      // onder het lg:-breakpoint), dus na Bereken zie je zonder zelf te
      // scrollen niet dat er iets is gebeurd. Vanaf lg: staan ze al naast
      // elkaar zichtbaar, dus dan niet scrollen.
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        requestAnimationFrame(() => {
          document.getElementById('wealth-chart')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        })
      }
    }, 50)
  }, [inputs, scenarios, isGeldig])

  return (
    // Responsive: stacked on mobile/portrait tablet, side-by-side on desktop/landscape
    <div className="flex flex-col lg:flex-row gap-5 lg:gap-6 min-h-0">
      {/* Left: Input panel — bounded height met altijd zichtbare scrollbar,
          en een vast onderin blijvende Bereken-knop zodat je 'm niet hoeft
          op te zoeken na het invullen van een veld. */}
      <div className="w-full lg:w-80 lg:flex-shrink-0">
        <div className="card !p-0 flex flex-col max-h-[75vh] lg:max-h-[calc(100vh-140px)] overflow-hidden">
          <div ref={scrollAreaRef} className="relative flex-1 min-h-0 overflow-y-auto visible-scrollbar p-4">
            <h2 className="text-sm font-medium text-ink mb-4">Invoer</h2>
            <InputPanel inputs={inputs} onChange={handleChange} result={result} />
            {showScrollHint && (
              // position:absolute (niet in de content-flow) zodat de plek
              // waar dit landt niet afhangt van de zichtbare paneelhoogte —
              // altijd onderin het zichtbare vlak, op elk scherm.
              <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-12 flex items-end justify-center bg-gradient-to-t from-panel to-transparent">
                <div className="mb-1.5 flex items-center justify-center w-7 h-7 rounded-full bg-panel border border-line animate-bounce">
                  <ChevronDown size={15} className="text-data-700" />
                </div>
              </div>
            )}
          </div>
          <div className="flex-shrink-0 border-t border-line-soft p-3 bg-panel">
            <button
              onClick={handleRunMonteCarlo}
              disabled={isCalculating || !isGeldig}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium bg-ink hover:bg-[#1F2C23] text-warmwhite rounded-[3px] transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <RefreshCw size={16} className={isCalculating ? 'animate-spin' : ''} />
              {isCalculating ? 'Berekenen…' : 'Bereken'}
            </button>
            {!isGeldig && (
              <p className="text-xs text-signal mt-2 text-center leading-relaxed">
                {leeftijden.errors[0]}
              </p>
            )}
            {calculationError && <p role="alert" className="text-sm text-signal">De berekening is niet gelukt. Probeer opnieuw. Je invoer blijft staan.</p>}
            {isGeldig && mcStale && berekening && !isCalculating && (
              <p className="text-xs text-body mt-2 text-center">Invoer gewijzigd — resultaat hiernaast is nog van de vorige berekening.</p>
            )}
          </div>
        </div>
      </div>

      {/* Right: Results — full width, scrollable */}
      <div className="flex-1 lg:overflow-y-auto">
        {!isGeldig || result === null ? (
          <div className="card">
            <h2 className="text-sm font-medium text-ink mb-2">Deze leeftijden kunnen niet samen</h2>
            <ul className="space-y-1">
              {leeftijden.errors.map((e, i) => (
                <li key={i} className="text-sm text-signal leading-relaxed">{e}</li>
              ))}
            </ul>
            <p className="text-xs text-body mt-3 leading-relaxed">
              Zolang de combinatie niets betekent laten we geen uitkomst zien. Een getal dat op een
              onmogelijke aanname rust is misleidender dan geen getal.
            </p>
          </div>
        ) : (
        <ResultsPanel
          inputs={rekenInputs}
          result={result}
          scenarioPanel={
            <ScenarioPanel
              scenarios={scenarios}
              onChange={handleScenarios}
              inputs={inputs}
              result={result}
              basisResult={basisResult}
              berekening={berekening}
              mcStale={mcStale}
            />
          }
          berekening={berekening}
          mcStale={mcStale}
          isCalculating={isCalculating}
          onRunMonteCarlo={handleRunMonteCarlo}
          clientName={clientName}
          onCloseSession={onCloseSession}
        />
        )}
        {isGeldig && leeftijden.notes.length > 0 && (
          <div className="card mt-4">
            {leeftijden.notes.map((n, i) => (
              <p key={i} className="text-xs text-body leading-relaxed">{n}</p>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
