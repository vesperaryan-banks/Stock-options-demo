import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  ArrowUpRight,
  Compass,
  Layers,
  ShieldCheck,
  PlayCircle,
} from 'lucide-react';
import { ALL_STRATEGY_IDS, STRATEGY_TEMPLATES } from '../lib/optionsMath.ts';
import type { StrategyPresetId, StrategyTemplateMeta } from '../types/market.ts';

type EduTopic = 'start' | 'navigation' | 'strategies' | 'mechanics';
type CategoryFilter = 'All' | StrategyTemplateMeta['category'];

interface EducationCenterProps {
  activeSymbol: string;
  onNavigateTab: (tab: 'lab' | 'chain' | 'scanner' | 'ai' | 'api') => void;
  onLoadStrategyExample: (strategyId: StrategyPresetId, symbolOverride?: string) => void;
}

const GETTING_STARTED_STEPS = [
  {
    step: '01',
    title: 'Select a Liquid Underlying & Read the Volatility Regime',
    summary:
      'Use the ticker search bar or quick-pick strip (SPY, QQQ, NVDA, AAPL, TSLA) to load live prices, 30-day Implied Volatility (IV30), 20-day Historical Volatility (HV20), IV Rank (IVR), RSI(14), and the ±1σ Expected Move.',
    ruleOfThumb:
      'High IVR (≥ 40) with IV30 > HV20 favors selling premium (Credit Spreads, Iron Condors). Low IVR (< 35) favors buying debit structures (Bull Call Debit, PMCC, Long Straddles).',
    actionLabel: 'Open Signal Scanner',
    targetTab: 'scanner' as const,
  },
  {
    step: '02',
    title: 'Pick or Filter a Strategy by Budget & Risk/Reward',
    summary:
      'In Options Lab, filter all 22 strategy presets by Category or scroll to Section 07 (Minimum Investment & Risk/Reward Matrix) to filter by your exact dollar budget (e.g., ≤ $500) and minimum potential R:R ratio.',
    ruleOfThumb:
      'Always confirm the exact 1-contract Minimum Investment (Net Debit, Spread Collateral, Cash-Secured, or Margin Est.) fits under 5% of total account capital.',
    actionLabel: 'Open Options Lab',
    targetTab: 'lab' as const,
  },
  {
    step: '03',
    title: 'Inspect Payoff Curves, Time Heatmap & Loss Anatomy',
    summary:
      'Before reading anyone’s opinion, inspect Section 02 (Payoff Curves & Price × Time Heatmap) and Section 06 (How This Structure Loses Money). Drag the Time Progression and IV Shock sliders to stress-test unrealized P&L before expiration.',
    ruleOfThumb:
      'For PMCC / Diagonals, confirm the Diagonal Overpayment Guard passes (Strike Width > Net Debit Paid) so a sudden rally never creates an upside loss.',
    actionLabel: 'Test in Options Lab',
    targetTab: 'lab' as const,
  },
  {
    step: '04',
    title: 'Verify the 5-Rule High-Probability Audit',
    summary:
      'Check Section 05 (Live High-Probability Audit) or the Signal Scanner Audit column. Every active structure is graded automatically across IV Regime, PoP, Pricing Efficiency, DTE Gamma Safety (21–65 DTE), and Technical Trend Alignment.',
    ruleOfThumb:
      'Focus execution on setups scoring HIGH-PROBABILITY CONFIRMED (4/5 or 5/5 passed) with zero failed mechanics gates.',
    actionLabel: 'View Verified Setups',
    targetTab: 'scanner' as const,
  },
  {
    step: '05',
    title: 'Copy the Complete Trade Ticket or Automate via Webhook',
    summary:
      'Once verified, open Section 04 (Copy-and-Paste Execution Package) or click Copy directly on any Signal Scanner row to grab exact OCC option symbols, net limit price, stop-loss triggers, 21-DTE exit rules, or webhook JSON.',
    ruleOfThumb:
      'Always place GTC take-profit orders immediately upon fill (e.g., 50% of max credit on spreads or 65% max spread width on debits).',
    actionLabel: 'Generate AI Signal',
    targetTab: 'ai' as const,
  },
];

const NAVIGATION_MAP = [
  {
    tab: 'lab' as const,
    name: 'Options Lab',
    purpose: 'Core strategy mechanics workbench, visual payoff simulator, and execution builder.',
    includes:
      '22 strategy presets · Interactive Payoff Curve & Price × Time Heatmap · Time/IV stress sliders · 1x–10x sizing & ± strike nudgers · Copy-and-Paste Ticket/Webhook/Journal · 5-rule Probability Audit · Loss Anatomy & Capital Matrix.',
  },
  {
    tab: 'chain' as const,
    name: 'Chain Explorer',
    purpose: 'Full multi-expiration options chain (`7d` to `270d`) with live BSM Greeks & skew.',
    includes:
      'Split Calls | Strike | Puts layout · Volatility Skew SVG curve · Bid/Ask/Mid, Volume, OI, IV, Delta, Gamma, Theta, Vega · 1-click Bid (Sell) or Ask (Buy) leg injection into Options Lab · CSV chain export.',
  },
  {
    tab: 'scanner' as const,
    name: 'Signal Scanner',
    purpose: 'Cross-market screener ranking 12 liquid tickers by volatility edge, capital, and R:R.',
    includes:
      'IV30 vs HV20 (VRP) · Directional bias · Suggested strategy · Min Capital & Max R:R filters · Confirmed High-Prob Only filter · 1-click Copy Verified Ticket or Inspect directly in Lab.',
  },
  {
    tab: 'ai' as const,
    name: 'AI Intelligence',
    purpose: 'Web-grounded sentiment & catalyst synthesis constrained to your exact risk limits.',
    includes:
      'Configurable Max Risk ($), Min PoP (%), Preferred DTE, and Risk Profile · Contrarian counter-thesis & catalyst risks · Structured trade signal ticket · Load AI legs straight into Options Lab or test Webhook dispatch.',
  },
  {
    tab: 'api' as const,
    name: 'API & Sheets',
    purpose: 'Programmatic JSON/CSV market data sandbox and live Google Sheets formulas.',
    includes:
      'Interactive REST endpoint tester (/quote, /chain, /candles, /scanner) · Ready-to-paste =IMPORTDATA(...) templates for streaming live spot, full 30-DTE Greeks, and 1-year OHLCV candles into spreadsheets.',
  },
];

const MECHANICS_TOPICS = [
  {
    title: 'Delta (Δ) — Directional Speed & Proxy Probability',
    detail:
      'Measures how much an option’s price moves per $1 change in the underlying stock. Absolute Delta (~0.30 Δ) also approximates the probability of that option expiring In-The-Money (meaning selling a 0.25 Δ option has roughly a 75% chance of expiring worthless).',
  },
  {
    title: 'Theta (Θ) — Daily Time Decay',
    detail:
      'Dollars gained or lost every single calendar day simply from time passing, assuming price and IV stay flat. Positive Net Theta means time works in your favor (credit spreads, Iron Condors, PMCC short leg); negative Net Theta means you are paying daily rent (long calls/puts, straddles).',
  },
  {
    title: 'Gamma (Γ) — Curvature & Expiration Acceleration Risk',
    detail:
      'Rate at which Delta changes per $1 move. Gamma explodes inside the final 14–21 DTE near ATM strikes. Closing or rolling short structures around 21 DTE prevents a small price wiggle from turning into rapid max loss.',
  },
  {
    title: 'Vega (ν) & Volatility Risk Premium (IV30 − HV20)',
    detail:
      'Vega measures P&L impact for every 1% shift in Implied Volatility. When IV30 trades well above HV20 and IV Rank ≥ 40, options are relatively expensive—giving short-vega structures a positive Volatility Risk Premium edge.',
  },
  {
    title: 'Minimum Investment Types Explained',
    detail:
      'Net Debit: Cash paid upfront (Long Calls, Debit Spreads, Calendars, PMCC). Spread Collateral: Max width minus credit collected (Iron Condors, Credit Spreads). Cash-Secured: Strike × 100 minus credit (Wheel Puts). Margin Req (Est.): ~20% Reg-T estimate for uncovered tail risk (Short Strangles).',
  },
  {
    title: 'How the 5-Rule Probability Audit Grades Trades',
    detail:
      '1) IV Regime & VRP alignment · 2) Lognormal Probability of Profit threshold · 3) Pricing Efficiency (Credit ≥ 0.30x R:R, Debit ≥ 1.0x R:R, or Diagonal Width > Debit) · 4) DTE Gamma Safety (21–65 DTE front cycle, ≥ 150 DTE LEAP for PMCC) · 5) Price vs. EMA20 & RSI(14) alignment.',
  },
];

export const EducationCenter: React.FC<EducationCenterProps> = ({
  activeSymbol,
  onNavigateTab,
  onLoadStrategyExample,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTopic, setActiveTopic] = useState<EduTopic>('start');
  const [strategySearch, setStrategySearch] = useState('');
  const [strategyCategory, setStrategyCategory] = useState<CategoryFilter>('All');

  const filteredStrategies = useMemo(() => {
    const q = strategySearch.trim().toLowerCase();
    return ALL_STRATEGY_IDS.map((id) => STRATEGY_TEMPLATES[id]).filter((tpl) => {
      if (strategyCategory !== 'All' && tpl.category !== strategyCategory) return false;
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.structuralEdge.toLowerCase().includes(q) ||
        tpl.idealIvRegime.toLowerCase().includes(q) ||
        tpl.bias.toLowerCase().includes(q)
      );
    });
  }, [strategySearch, strategyCategory]);

  const handleLoadAndFocus = (id: StrategyPresetId, sym?: string) => {
    onLoadStrategyExample(id, sym);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <section
      id="vesper-education-center"
      aria-label="VesperOptions Education and Getting Started Guide"
      className="mt-8 vesper-card rounded-xl overflow-hidden"
    >
      {/* Clickable Header Toggle */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        className="w-full px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-left vesper-row-hover transition-colors focus:outline-none"
      >
        <div className="flex items-start sm:items-center gap-3.5">
          <div
            style={{ color: 'var(--accent-gold)', borderColor: 'var(--border-gold)' }}
            className="p-2 rounded-lg vesper-recessed shrink-0"
          >
            <BookOpen className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <h2 className="text-sm sm:text-base font-semibold text-[var(--text-primary)]">
                Education &amp; Getting Started Guide
              </h2>
              <span className="text-xs font-mono text-[var(--text-muted)]">
                4 Modules · 22 Strategy Playbooks
              </span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Press to learn how to navigate VesperOptions, get started step-by-step, master all 22 options structures, and read the risk audit
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg vesper-btn-inspect whitespace-nowrap shrink-0">
          {isOpen ? 'Hide Guide' : 'Open Guide'}
          {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </span>
      </button>

      {isOpen && (
        <div style={{ borderColor: 'var(--border-hairline)' }} className="border-t">
          {/* Sub-Navigation Bar */}
          <div
            style={{ backgroundColor: 'var(--bg-recessed)', borderColor: 'var(--border-hairline)' }}
            className="px-5 py-3 border-b flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex flex-wrap items-center gap-1 p-1 vesper-card rounded-lg">
              {([
                ['start', 'Getting Started', PlayCircle],
                ['navigation', 'App Navigation', Compass],
                ['strategies', '22 Strategies Library', Layers],
                ['mechanics', 'Greeks & Audit Rules', ShieldCheck],
              ] as const).map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTopic(key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    activeTopic === key
                      ? 'vesper-btn-gold font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>

            <div className="text-[11px] font-mono text-[var(--text-secondary)]">
              Active Ticker Context: <strong className="text-[var(--text-primary)]">{activeSymbol}</strong>
            </div>
          </div>

          {/* Topic 1: Getting Started */}
          {activeTopic === 'start' && (
            <div className="p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    How to Get Started in 5 Mechanical Steps
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Follow this exact sequence before placing any live stock options trade
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleLoadAndFocus('iron-condor', 'QQQ')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg vesper-btn-gold whitespace-nowrap shrink-0"
                >
                  Load 5/5 Confirmed Example (QQQ Iron Condor)
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="vesper-divide-y vesper-recessed rounded-xl">
                {GETTING_STARTED_STEPS.map((item) => (
                  <div
                    key={item.step}
                    className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 max-w-4xl">
                      <div className="flex items-center gap-2.5">
                        <span style={{ color: 'var(--accent-gold)' }} className="text-xs font-mono font-semibold">
                          Step {item.step}
                        </span>
                        <span className="text-[var(--text-muted)]">·</span>
                        <h4 className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                          {item.title}
                        </h4>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{item.summary}</p>
                      <p style={{ color: 'var(--status-bullish)' }} className="text-[11px] font-mono leading-relaxed">
                        Rule of Thumb: {item.ruleOfThumb}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onNavigateTab(item.targetTab);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg vesper-btn-inspect whitespace-nowrap shrink-0 self-start lg:self-center"
                    >
                      {item.actionLabel}
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Topic 2: App Navigation */}
          {activeTopic === 'navigation' && (
            <div className="p-5 sm:p-6 space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Workspace Navigation &amp; Interface Tour
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Where every tool lives across the 5 main views and the top ticker bar
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {NAVIGATION_MAP.map((nav) => (
                  <div
                    key={nav.tab}
                    className="p-4 rounded-xl vesper-recessed flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-sm font-semibold text-[var(--text-primary)]">{nav.name}</h4>
                        <span className="text-[11px] font-mono text-[var(--text-muted)]">Top Tab</span>
                      </div>
                      <p className="text-xs text-[var(--text-primary)] leading-relaxed">{nav.purpose}</p>
                      <p
                        style={{ borderColor: 'var(--border-hairline)' }}
                        className="text-[11px] text-[var(--text-secondary)] leading-relaxed pt-1 border-t"
                      >
                        {nav.includes}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigateTab(nav.tab);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg vesper-btn-outline whitespace-nowrap"
                    >
                      Go to {nav.name}
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}

                <div className="p-4 rounded-xl vesper-recessed space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                      Ticker &amp; Telemetry Toolbar
                    </h4>
                    <span className="text-[11px] font-mono text-[var(--text-muted)]">Always Visible</span>
                  </div>
                  <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                    Anchored just below the main header so switching symbols updates your Options Lab, Chain, AI Engine, and Sheets formulas in sync.
                  </p>
                  <p
                    style={{ borderColor: 'var(--border-hairline)' }}
                    className="text-[11px] text-[var(--text-secondary)] leading-relaxed pt-1 border-t"
                  >
                    Displays Spot price &amp; % change · IV30 vs HV20 · IV Rank (IVR) · RSI(14) momentum · ±1σ 30-day Expected Move · Quick-refresh button.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Topic 3: All 22 Strategies Library */}
          {activeTopic === 'strategies' && (
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    All 22 Options Strategies Playbook
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Search any structure to read its structural edge, ideal IV regime, and load it directly onto {activeSymbol}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={strategySearch}
                    onChange={(e) => setStrategySearch(e.target.value)}
                    placeholder="Search strategies (e.g. PMCC, Condor)..."
                    className="w-56 vesper-input rounded-lg px-3 py-1.5 text-xs placeholder:text-[var(--text-muted)]"
                  />
                  <div className="flex flex-wrap items-center gap-1 p-1 vesper-recessed rounded-lg">
                    {(
                      [
                        'All',
                        'Term Structure',
                        'Income / Credit',
                        'Directional / Debit',
                        'Volatility / Neutral',
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setStrategyCategory(cat)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                          strategyCategory === cat
                            ? 'vesper-btn-gold font-semibold'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {filteredStrategies.length === 0 ? (
                <div className="py-8 text-center text-xs text-[var(--text-secondary)] vesper-recessed rounded-xl">
                  No strategies match &ldquo;{strategySearch}&rdquo;. Clear search or select &ldquo;All&rdquo;.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {filteredStrategies.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="p-4 rounded-xl vesper-recessed flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-sm font-semibold text-[var(--text-primary)]">{tpl.name}</h4>
                          <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                            {tpl.category} ·{' '}
                            <span
                              style={{
                                color:
                                  tpl.bias === 'Bullish'
                                    ? 'var(--status-bullish)'
                                    : tpl.bias === 'Bearish'
                                      ? 'var(--status-bearish)'
                                      : tpl.bias === 'Volatile'
                                        ? 'var(--status-volatile)'
                                        : 'var(--status-neutral)',
                              }}
                              className="font-semibold"
                            >
                              {tpl.bias}
                            </span>
                          </span>
                        </div>
                        <div style={{ color: 'var(--accent-gold)' }} className="text-[11px] font-mono">
                          Ideal Regime: {tpl.idealIvRegime}
                        </div>
                        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                          {tpl.structuralEdge}
                        </p>
                        <div
                          style={{ borderColor: 'var(--border-hairline)' }}
                          className="pt-2 border-t space-y-1 text-[11px] text-[var(--text-secondary)]"
                        >
                          <div>
                            <strong className="text-[var(--text-primary)] font-medium">Key Entry:</strong>{' '}
                            {tpl.entryRules[0]}
                          </div>
                          <div>
                            <strong className="text-[var(--text-primary)] font-medium">Key Exit:</strong>{' '}
                            {tpl.exitRules[0]}
                          </div>
                        </div>
                      </div>

                      <div className="pt-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleLoadAndFocus(tpl.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg vesper-btn-inspect whitespace-nowrap shrink-0"
                        >
                          Load {tpl.name} on {activeSymbol}
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Topic 4: Greeks, Capital & Checklist Mechanics */}
          {activeTopic === 'mechanics' && (
            <div className="p-5 sm:p-6 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Options Greeks, Capital Math &amp; Probability Checklist Rules
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Core formulas and thresholds powering VesperOptions payoff diagrams and pre-trade verification
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {MECHANICS_TOPICS.map((item) => (
                  <div
                    key={item.title}
                    className="p-4 rounded-xl vesper-recessed space-y-1.5"
                  >
                    <h4 style={{ color: 'var(--accent-gold)' }} className="text-xs sm:text-sm font-semibold">
                      {item.title}
                    </h4>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
