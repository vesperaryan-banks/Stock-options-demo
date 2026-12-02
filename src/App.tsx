import React, { useCallback, useEffect, useState } from 'react';
import { Search, Sparkles, RefreshCw, Sun, Moon } from 'lucide-react';
import { buildPresetLegs } from './lib/optionsMath.ts';
import type {
  AISentimentAndSignal,
  OptionContract,
  OptionsChainResponse,
  StrategyLeg,
  StrategyPresetId,
} from './types/market.ts';
import { OptionsLab } from './components/OptionsLab.tsx';
import { ChainExplorer } from './components/ChainExplorer.tsx';
import { SignalScanner } from './components/SignalScanner.tsx';
import { AIIntelligence } from './components/AIIntelligence.tsx';
import { ApiAndSheets } from './components/ApiAndSheets.tsx';
import { AvTrajectoryLogo, BrandBanner } from './components/BrandBanner.tsx';
import { EducationCenter } from './components/EducationCenter.tsx';

type ActiveTab = 'lab' | 'chain' | 'scanner' | 'ai' | 'api';
type ThemeMode = 'dark' | 'light';

const QUICK_TICKERS = ['SPY', 'QQQ', 'NVDA', 'AAPL', 'TSLA', 'AMD', 'META', 'MSFT'];
const THEME_STORAGE_KEY = 'vesperoptions-theme';

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'light' || saved === 'dark' ? saved : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));

  const [activeTab, setActiveTab] = useState<ActiveTab>('lab');
  const [symbol, setSymbol] = useState('SPY');
  const [searchInput, setSearchInput] = useState('');
  const [marketData, setMarketData] = useState<OptionsChainResponse | null>(null);
  const [loadingMarket, setLoadingMarket] = useState(true);
  const [marketError, setMarketError] = useState<string | null>(null);

  const [activePreset, setActivePreset] = useState<StrategyPresetId>('iron-condor');
  const [legs, setLegs] = useState<StrategyLeg[]>([]);

  const [aiAnalysis, setAiAnalysis] = useState<AISentimentAndSignal | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const loadMarketData = useCallback(
    async (targetSymbol: string, presetToApply?: StrategyPresetId) => {
      const clean = targetSymbol.trim().toUpperCase();
      if (!clean) return;
      setLoadingMarket(true);
      setMarketError(null);
      try {
        const res = await fetch(`/api/market/chain/${encodeURIComponent(clean)}`);
        if (!res.ok) throw new Error(`Failed to fetch data for ${clean}`);
        const bundle = (await res.json()) as OptionsChainResponse;
        setMarketData(bundle);
        setSymbol(bundle.quote.symbol);

        const nextPreset = presetToApply ?? activePreset;
        if (nextPreset !== 'custom' || presetToApply) {
          setActivePreset(nextPreset);
          setLegs(buildPresetLegs(nextPreset, bundle.quote, bundle.expirations));
        }
        setAiAnalysis((prev) => (prev?.ticker === bundle.quote.symbol ? prev : null));
        setAiError(null);
      } catch (err) {
        setMarketError(err instanceof Error ? err.message : 'Unable to load market data.');
      } finally {
        setLoadingMarket(false);
      }
    },
    [activePreset]
  );

  useEffect(() => {
    loadMarketData('SPY', 'iron-condor');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectPreset = (presetId: StrategyPresetId) => {
    setActivePreset(presetId);
    if (marketData) {
      setLegs(buildPresetLegs(presetId, marketData.quote, marketData.expirations));
    }
  };

  const handleUpdateLegs = (updated: StrategyLeg[]) => {
    setActivePreset('custom');
    setLegs(updated);
  };

  const handleAddLegFromChain = (contract: OptionContract, action: 'buy' | 'sell') => {
    const newLeg: StrategyLeg = {
      id: `${contract.occSymbol}-${action}-${Date.now()}`,
      action,
      type: contract.type,
      strike: contract.strike,
      expiration: contract.expiration,
      dte: contract.dte,
      qty: 1,
      price: contract.mid,
      iv: contract.iv,
      delta: contract.delta,
      gamma: contract.gamma,
      theta: contract.theta,
      vega: contract.vega,
    };
    setActivePreset('custom');
    setLegs((prev) => [...prev, newLeg]);
  };

  const handleRunAIAnalysis = async (riskParams?: {
    maxRiskDollars: number;
    minPopPercent: number;
    preferredDte: number;
    riskTolerance: 'conservative' | 'balanced' | 'aggressive';
  }) => {
    setActiveTab('ai');
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol,
          riskParams: riskParams ?? {
            maxRiskDollars: 500,
            minPopPercent: 65,
            preferredDte: 30,
            riskTolerance: 'balanced',
          },
        }),
      });
      const json = (await res.json()) as AISentimentAndSignal & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'AI analysis failed');
      }
      setAiAnalysis(json);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI signal.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleLoadSetupFromScanner = (targetSymbol: string, strategyId: StrategyPresetId) => {
    setActiveTab('lab');
    if (targetSymbol === symbol && marketData) {
      setActivePreset(strategyId);
      setLegs(buildPresetLegs(strategyId, marketData.quote, marketData.expirations));
    } else {
      loadMarketData(targetSymbol, strategyId);
    }
  };

  const handleLoadAIStrategy = (
    strategyId: StrategyPresetId,
    aiLegs?: AISentimentAndSignal['automationSignal']['legs']
  ) => {
    if (!marketData) return;
    if (aiLegs && aiLegs.length > 0) {
      const mappedLegs: StrategyLeg[] = aiLegs.map((al, idx) => {
        const cycle =
          marketData.expirations.reduce((prev, curr) =>
            Math.abs(curr.dte - al.dte) < Math.abs(prev.dte - al.dte) ? curr : prev
          ) ?? marketData.expirations[0];
        const pool = al.type === 'call' ? cycle.calls : cycle.puts;
        const contract =
          pool.reduce((prev, curr) =>
            Math.abs(curr.strike - al.strike) < Math.abs(prev.strike - al.strike) ? curr : prev
          ) ?? pool[0];

        return {
          id: `ai-${contract.occSymbol}-${idx}`,
          action: al.action === 'sell' ? 'sell' : 'buy',
          type: contract.type,
          strike: contract.strike,
          expiration: contract.expiration,
          dte: contract.dte,
          qty: Math.max(1, al.qty || 1),
          price: contract.mid,
          iv: contract.iv,
          delta: contract.delta,
          gamma: contract.gamma,
          theta: contract.theta,
          vega: contract.vega,
        };
      });
      setActivePreset(strategyId);
      setLegs(mappedLegs);
    } else {
      handleSelectPreset(strategyId);
    }
    setActiveTab('lab');
  };

  const handleLoadStrategyFromEducation = (
    strategyId: StrategyPresetId,
    symbolOverride?: string
  ) => {
    const targetSym = (symbolOverride ?? symbol).toUpperCase();
    setActiveTab('lab');
    if (targetSym === symbol && marketData) {
      setActivePreset(strategyId);
      setLegs(buildPresetLegs(strategyId, marketData.quote, marketData.expirations));
    } else {
      loadMarketData(targetSym, strategyId);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchInput.trim()) {
      loadMarketData(searchInput.trim());
      setSearchInput('');
    }
  };

  const quote = marketData?.quote;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header
        style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border-hairline)' }}
        className="border-b sticky top-0 z-30 backdrop-blur-sm"
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand monogram & wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('lab')}
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 font-display focus:outline-none"
          >
            <AvTrajectoryLogo className="w-7 h-5" />
            <span>VesperOptions</span>
          </button>

          {/* Zone 2: 5 clean single-line navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {([
              ['lab', 'Options Lab'],
              ['chain', 'Chain Explorer'],
              ['scanner', 'Signal Scanner'],
              ['ai', 'AI Intelligence'],
              ['api', 'API & Sheets'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                style={{
                  borderColor: activeTab === key ? 'var(--accent-gold)' : 'transparent',
                }}
                className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === key
                    ? 'text-[var(--text-primary)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Theme Toggle + Primary Gold/Bronze CTA */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg vesper-btn-outline whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5 text-[var(--accent-champagne)]" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-[var(--accent-gold)]" />
              )}
              <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleRunAIAnalysis()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg vesper-btn-gold whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Run AI Signal
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <div
          style={{ borderColor: 'var(--border-subtle)' }}
          className="flex md:hidden items-center gap-4 px-4 pb-2.5 overflow-x-auto text-xs font-medium border-t pt-2"
        >
          {([
            ['lab', 'Options Lab'],
            ['chain', 'Chain Explorer'],
            ['scanner', 'Signal Scanner'],
            ['ai', 'AI Intelligence'],
            ['api', 'API & Sheets'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              style={{
                borderColor: activeTab === key ? 'var(--accent-gold)' : 'transparent',
              }}
              className={`whitespace-nowrap shrink-0 pb-1 border-b-2 ${
                activeTab === key
                  ? 'text-[var(--text-primary)] font-semibold'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {/* Workspace Ticker & Market Telemetry Toolbar */}
      <section
        style={{ backgroundColor: 'var(--bg-toolbar)', borderColor: 'var(--border-hairline)' }}
        className="border-b"
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <form onSubmit={handleSearchSubmit} className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Ticker (e.g. NVDA)..."
                aria-label="Search stock ticker"
                className="w-44 vesper-input rounded-lg pl-8 pr-3 py-1.5 text-xs font-mono placeholder:text-[var(--text-muted)]"
              />
            </form>

            <div className="flex items-center gap-1 p-1 vesper-recessed rounded-lg overflow-x-auto">
              {QUICK_TICKERS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => loadMarketData(t)}
                  className={`px-2.5 py-1 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    symbol === t
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs border border-[var(--border-gold)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {quote && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums">
              <div className="flex items-center gap-2">
                <span className="font-sans font-semibold text-[var(--text-primary)]">
                  {quote.symbol}
                </span>
                <span className="text-[var(--text-secondary)] font-sans hidden sm:inline">
                  · {quote.name}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  ${quote.price.toFixed(2)}
                </span>
                <span
                  style={{
                    color:
                      quote.change >= 0 ? 'var(--status-bullish)' : 'var(--status-bearish)',
                  }}
                >
                  {quote.change >= 0 ? '+' : ''}
                  {quote.change.toFixed(2)} ({quote.changePercent >= 0 ? '+' : ''}
                  {quote.changePercent.toFixed(2)}%)
                </span>
              </div>
              <div className="text-[var(--text-secondary)] flex items-center gap-2.5">
                <span>IV30 {quote.iv30}%</span>
                <span className="text-[var(--text-muted)]">·</span>
                <span>HV20 {quote.hv20}%</span>
                <span className="text-[var(--text-muted)]">·</span>
                <span>IVR {quote.ivRank}</span>
                <span className="text-[var(--text-muted)]">·</span>
                <span>RSI {quote.rsi14}</span>
                <span className="text-[var(--text-muted)]">·</span>
                <span>1σ ±${quote.expectedMove1SD.toFixed(2)}</span>
              </div>
              <button
                type="button"
                onClick={() => loadMarketData(symbol)}
                title="Refresh quote and chain"
                className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingMarket ? 'animate-spin' : ''}`} />
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Main Content Viewport */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        <BrandBanner />
        {marketError && (
          <div
            style={{
              backgroundColor: 'var(--status-bearish-soft)',
              borderColor: 'var(--status-bearish)',
              color: 'var(--status-bearish)',
            }}
            className="mb-6 p-4 border rounded-xl flex items-center justify-between gap-4 text-xs"
          >
            <span>{marketError}</span>
            <button
              type="button"
              onClick={() => loadMarketData(symbol)}
              className="px-3 py-1.5 rounded-lg font-medium vesper-btn-outline"
            >
              Retry
            </button>
          </div>
        )}

        {loadingMarket && !marketData ? (
          <div className="space-y-4">
            <div className="h-24 vesper-card rounded-xl animate-pulse" />
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div className="xl:col-span-7 h-96 vesper-card rounded-xl animate-pulse" />
              <div className="xl:col-span-5 h-96 vesper-card rounded-xl animate-pulse" />
            </div>
          </div>
        ) : (
          marketData && (
            <>
              {activeTab === 'lab' && (
                <OptionsLab
                  quote={marketData.quote}
                  candles={marketData.candles}
                  expirations={marketData.expirations}
                  activePreset={activePreset}
                  legs={legs}
                  onSelectPreset={handleSelectPreset}
                  onUpdateLegs={handleUpdateLegs}
                  onOpenChain={() => setActiveTab('chain')}
                />
              )}

              {activeTab === 'chain' && (
                <ChainExplorer
                  quote={marketData.quote}
                  expirations={marketData.expirations}
                  onAddLegFromChain={handleAddLegFromChain}
                />
              )}

              {activeTab === 'scanner' && (
                <SignalScanner onLoadSetup={handleLoadSetupFromScanner} />
              )}

              {activeTab === 'ai' && (
                <AIIntelligence
                  quote={marketData.quote}
                  analysis={aiAnalysis}
                  loading={aiLoading}
                  error={aiError}
                  onRunAnalysis={handleRunAIAnalysis}
                  onLoadRecommendedStrategy={handleLoadAIStrategy}
                />
              )}

              {activeTab === 'api' && <ApiAndSheets quote={marketData.quote} />}
            </>
          )
        )}

        <EducationCenter
          activeSymbol={symbol}
          onNavigateTab={setActiveTab}
          onLoadStrategyExample={handleLoadStrategyFromEducation}
        />
      </main>

      {/* Clean Minimal Footer */}
      <footer
        style={{ borderColor: 'var(--border-hairline)' }}
        className="border-t py-4 px-4 sm:px-6 text-xs text-[var(--text-secondary)]"
      >
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <span>
            VesperOptions by Aryan Vesper · Stock Options Mechanics &amp; AI Signal Terminal
          </span>
          {quote && (
            <span className="font-mono text-[11px]">
              Feed: {quote.dataSource === 'live-yahoo' ? 'Live Equity Quotes + Calibrated BSM Greeks' : 'Calibrated BSM Market Model'}
            </span>
          )}
        </div>
      </footer>
    </div>
  );
}
