import React, { useCallback, useEffect, useState } from 'react';
import { Search, Sparkles, RefreshCw } from 'lucide-react';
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

type ActiveTab = 'lab' | 'chain' | 'scanner' | 'ai' | 'api';

const QUICK_TICKERS = ['SPY', 'QQQ', 'NVDA', 'AAPL', 'TSLA', 'AMD', 'META', 'MSFT'];

export default function App() {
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
        // Clear stale AI analysis if ticker changed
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

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchInput.trim()) {
      loadMarketData(searchInput.trim());
      setSearchInput('');
    }
  };

  const quote = marketData?.quote;

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="border-b border-slate-800/90 bg-[#0B1120]/95 sticky top-0 z-30 backdrop-blur-sm">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('lab')}
            className="text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0 font-display focus:outline-none"
          >
            StrataFlow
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
                className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === key
                    ? 'border-blue-500 text-slate-100'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => handleRunAIAnalysis()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Run AI Signal
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <div className="flex md:hidden items-center gap-4 px-4 pb-2.5 overflow-x-auto text-xs font-medium border-t border-slate-800/60 pt-2">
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
              className={`whitespace-nowrap shrink-0 pb-1 border-b-2 ${
                activeTab === key
                  ? 'border-blue-500 text-slate-100'
                  : 'border-transparent text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {/* Workspace Ticker & Market Telemetry Toolbar */}
      <section className="border-b border-slate-800/80 bg-[#0E1629]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <form onSubmit={handleSearchSubmit} className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Ticker (e.g. NVDA)..."
                aria-label="Search stock ticker"
                className="w-44 bg-slate-900 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </form>

            <div className="flex items-center gap-1 p-1 bg-slate-900/90 border border-slate-800 rounded-lg overflow-x-auto">
              {QUICK_TICKERS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => loadMarketData(t)}
                  className={`px-2.5 py-1 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    symbol === t
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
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
                <span className="font-sans font-semibold text-slate-100">{quote.symbol}</span>
                <span className="text-slate-400 font-sans hidden sm:inline">· {quote.name}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-semibold text-white">
                  ${quote.price.toFixed(2)}
                </span>
                <span className={quote.change >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {quote.change >= 0 ? '+' : ''}
                  {quote.change.toFixed(2)} ({quote.changePercent >= 0 ? '+' : ''}
                  {quote.changePercent.toFixed(2)}%)
                </span>
              </div>
              <div className="text-slate-400 flex items-center gap-2.5">
                <span>IV30 {quote.iv30}%</span>
                <span className="text-slate-700">·</span>
                <span>HV20 {quote.hv20}%</span>
                <span className="text-slate-700">·</span>
                <span>IVR {quote.ivRank}</span>
                <span className="text-slate-700">·</span>
                <span>RSI {quote.rsi14}</span>
                <span className="text-slate-700">·</span>
                <span>1σ ±${quote.expectedMove1SD.toFixed(2)}</span>
              </div>
              <button
                type="button"
                onClick={() => loadMarketData(symbol)}
                title="Refresh quote and chain"
                className="p-1 text-slate-400 hover:text-slate-200 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingMarket ? 'animate-spin' : ''}`} />
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Main Content Viewport */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        {marketError && (
          <div className="mb-6 p-4 bg-rose-500/10 border border-rose-500/30 rounded-xl flex items-center justify-between gap-4 text-xs text-rose-200">
            <span>{marketError}</span>
            <button
              type="button"
              onClick={() => loadMarketData(symbol)}
              className="px-3 py-1.5 bg-rose-500/20 hover:bg-rose-500/30 rounded-lg font-medium"
            >
              Retry
            </button>
          </div>
        )}

        {loadingMarket && !marketData ? (
          <div className="space-y-4">
            <div className="h-24 bg-[#111827] border border-slate-800 rounded-xl animate-pulse" />
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div className="xl:col-span-7 h-96 bg-[#111827] border border-slate-800 rounded-xl animate-pulse" />
              <div className="xl:col-span-5 h-96 bg-[#111827] border border-slate-800 rounded-xl animate-pulse" />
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
      </main>

      {/* Clean Minimal Footer */}
      <footer className="border-t border-slate-800/80 py-4 px-4 sm:px-6 text-xs text-slate-500">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <span>
            StrataFlow Options Analytics · Mechanics-First Risk Mapping &amp; AI Signal Synthesis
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
