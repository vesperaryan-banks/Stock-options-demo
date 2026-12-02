import React, { useState } from 'react';
import {
  Sparkles,
  Copy,
  Check,
  Send,
  ArrowUpRight,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';
import type {
  AISentimentAndSignal,
  StockQuote,
  StrategyPresetId,
} from '../types/market.ts';

interface AIIntelligenceProps {
  quote: StockQuote;
  analysis: AISentimentAndSignal | null;
  loading: boolean;
  error: string | null;
  onRunAnalysis: (riskParams: {
    maxRiskDollars: number;
    minPopPercent: number;
    preferredDte: number;
    riskTolerance: 'conservative' | 'balanced' | 'aggressive';
  }) => void;
  onLoadRecommendedStrategy: (
    strategyId: StrategyPresetId,
    aiLegs?: AISentimentAndSignal['automationSignal']['legs']
  ) => void;
}

export const AIIntelligence: React.FC<AIIntelligenceProps> = ({
  quote,
  analysis,
  loading,
  error,
  onRunAnalysis,
  onLoadRecommendedStrategy,
}) => {
  const [maxRiskDollars, setMaxRiskDollars] = useState(500);
  const [minPopPercent, setMinPopPercent] = useState(65);
  const [preferredDte, setPreferredDte] = useState(30);
  const [riskTolerance, setRiskTolerance] = useState<'conservative' | 'balanced' | 'aggressive'>('balanced');

  const [copiedPayload, setCopiedPayload] = useState(false);
  const [dispatchResult, setDispatchResult] = useState<string | null>(null);
  const [dispatching, setDispatching] = useState(false);

  const handleCopyPayload = async () => {
    if (!analysis) return;
    await navigator.clipboard.writeText(JSON.stringify(analysis.automationSignal, null, 2));
    setCopiedPayload(true);
    setTimeout(() => setCopiedPayload(false), 1800);
  };

  const handleTestWebhook = async () => {
    if (!analysis) return;
    setDispatching(true);
    setDispatchResult(null);
    try {
      const res = await fetch('/api/ai/webhook-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(analysis.automationSignal),
      });
      const json = (await res.json()) as { validationStatus?: string; receivedAt?: string; error?: string };
      if (!res.ok) throw new Error(json.error || 'Dispatch check failed');
      setDispatchResult(
        `Webhook schema validated (${json.validationStatus}) at ${new Date(
          json.receivedAt || Date.now()
        ).toLocaleTimeString()}`
      );
    } catch (err) {
      setDispatchResult(err instanceof Error ? err.message : 'Failed to validate webhook payload.');
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Predefined Risk Parameters & Trigger Bar */}
      <div className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">
              01. AI Sentiment &amp; Automated Signal Engine ({quote.symbol})
            </h2>
            <p className="text-xs text-slate-400">
              Synthesizes real-time news catalysts, options flow volume, and IV-HV spread constrained by your predefined risk parameters
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() =>
              onRunAnalysis({
                maxRiskDollars,
                minPopPercent,
                preferredDte,
                riskTolerance,
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {loading ? `Analyzing ${quote.symbol}...` : `Generate ${quote.symbol} AI Signal`}
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-slate-800/80">
          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Max Risk Per Trade ($)
            </label>
            <input
              type="number"
              min={100}
              max={50000}
              step={50}
              value={maxRiskDollars}
              onChange={(e) => setMaxRiskDollars(Number(e.target.value) || 500)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Min Probability of Profit (%)
            </label>
            <input
              type="number"
              min={30}
              max={90}
              step={5}
              value={minPopPercent}
              onChange={(e) => setMinPopPercent(Number(e.target.value) || 65)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Target Expiration (DTE)
            </label>
            <select
              value={preferredDte}
              onChange={(e) => setPreferredDte(Number(e.target.value))}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
            >
              <option value={7}>7 DTE (Weekly)</option>
              <option value={14}>14 DTE (Bi-Weekly)</option>
              <option value={30}>30 DTE (Monthly Core)</option>
              <option value={45}>45 DTE (Optimal Theta)</option>
              <option value={60}>60 DTE (Swing)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Risk Profile
            </label>
            <select
              value={riskTolerance}
              onChange={(e) =>
                setRiskTolerance(e.target.value as 'conservative' | 'balanced' | 'aggressive')
              }
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
            >
              <option value="conservative">Conservative (High PoP / Defined)</option>
              <option value="balanced">Balanced (EV Optimized)</option>
              <option value="aggressive">Aggressive (Directional Leverage)</option>
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-3 p-4 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold text-rose-300">AI Signal Generation Error</div>
            <p className="mt-1 text-rose-200/90">{error}</p>
          </div>
        </div>
      )}

      {loading && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4">
            <div className="h-5 w-48 bg-slate-800 rounded animate-pulse" />
            <div className="h-20 w-full bg-slate-800/70 rounded animate-pulse" />
            <div className="h-32 w-full bg-slate-800/50 rounded animate-pulse" />
          </div>
          <div className="lg:col-span-5 bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4">
            <div className="h-5 w-44 bg-slate-800 rounded animate-pulse" />
            <div className="h-44 w-full bg-slate-800/60 rounded animate-pulse" />
          </div>
        </div>
      )}

      {!loading && !analysis && !error && (
        <div className="bg-[#111827] border border-slate-800 rounded-xl p-10 text-center">
          <h3 className="text-base font-semibold text-slate-100">
            Ready to Synthesize Deep Sentiment &amp; Options Signal for {quote.symbol}
          </h3>
          <p className="mt-2 text-xs text-slate-400 max-w-xl mx-auto leading-relaxed">
            Configure your max risk, minimum PoP, and DTE parameters above, then click &ldquo;Generate {quote.symbol} AI Signal&rdquo; to combine real-time web catalysts with live options skew and volume positioning.
          </p>
          <button
            type="button"
            onClick={() =>
              onRunAnalysis({
                maxRiskDollars,
                minPopPercent,
                preferredDte,
                riskTolerance,
              })
            }
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Run Deep AI Analysis
          </button>
        </div>
      )}

      {!loading && analysis && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7/12: Sentiment Intelligence & Grounded Catalysts */}
          <div className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-xl divide-y divide-slate-800/80">
            <div className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 mb-2">
                <span>
                  Directional Bias:{' '}
                  <strong
                    className={
                      analysis.directionalBias === 'Bullish'
                        ? 'text-emerald-400'
                        : analysis.directionalBias === 'Bearish'
                          ? 'text-rose-400'
                          : 'text-amber-300'
                    }
                  >
                    {analysis.directionalBias}
                  </strong>
                  <span className="mx-2 text-slate-600">·</span>
                  Vol Regime: <strong className="text-slate-200">{analysis.volatilityBias}</strong>
                  <span className="mx-2 text-slate-600">·</span>
                  Conviction: <strong className="text-slate-200">{analysis.conviction}</strong>
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  {new Date(analysis.analyzedAt).toLocaleTimeString()}
                </span>
              </div>
              <h3 className="text-sm font-semibold text-slate-100">
                02. Multi-Factor Market Sentiment &amp; Options Flow Read
              </h3>
              <p className="mt-2 text-xs text-slate-300 leading-relaxed">{analysis.summary}</p>
            </div>

            {/* Factor Breakdown */}
            <div className="p-5 space-y-3">
              <div className="text-xs font-semibold text-slate-200">Sentiment &amp; Flow Factors</div>
              <div className="divide-y divide-slate-800/60">
                {analysis.sentimentFactors.map((f, idx) => (
                  <div key={idx} className={idx > 0 ? 'pt-3 mt-3' : ''}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-100">{f.factor}</span>
                      <span className="text-[11px] font-mono">
                        <span
                          className={
                            f.stance === 'Bullish'
                              ? 'text-emerald-400'
                              : f.stance === 'Bearish'
                                ? 'text-rose-400'
                                : 'text-slate-300'
                          }
                        >
                          {f.stance}
                        </span>
                        <span className="mx-1.5 text-slate-600">·</span>
                        <span className="text-slate-400">{f.impact} Impact</span>
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400 leading-relaxed">{f.detail}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Catalyst Risks & Counter-Thesis */}
            <div className="p-5 space-y-3">
              <div className="text-xs font-semibold text-amber-300">
                Contrarian Counter-Thesis &amp; Catalyst Risks
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">{analysis.counterThesis}</p>
              {analysis.catalystRisks.length > 0 && (
                <ul className="space-y-1 text-xs text-slate-400 pt-1">
                  {analysis.catalystRisks.map((risk, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="font-mono text-slate-500">•</span>
                      <span>{risk}</span>
                    </li>
                  ))}
                </ul>
              )}

              {analysis.groundingSources.length > 0 && (
                <div className="pt-3 border-t border-slate-800/60">
                  <div className="text-[11px] font-medium text-slate-400 mb-1.5">
                    Live Web Grounding Sources
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {analysis.groundingSources.map((src, idx) => (
                      <a
                        key={idx}
                        href={src.uri}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-blue-400 hover:text-blue-300 hover:underline"
                      >
                        {src.title}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right 5/12: Automated Trading Signal & Webhook Execution Payload */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-[#111827] border border-slate-800 rounded-xl divide-y divide-slate-800/80">
              <div className="p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-100">
                    03. Automated Trade Signal Ticket
                  </h3>
                  <span className="text-xs font-mono text-blue-400">
                    {analysis.automationSignal.orderType}
                  </span>
                </div>
                <div className="mt-2 text-base font-semibold text-emerald-400">
                  {analysis.recommendedTrade.strategyName}
                </div>
                <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
                  {analysis.recommendedTrade.thesis}
                </p>
              </div>

              <div className="p-5 space-y-2.5 text-xs">
                <div className="flex justify-between gap-3">
                  <span className="text-slate-400">Entry Spot Zone</span>
                  <span className="font-mono text-slate-100 text-right">
                    {analysis.recommendedTrade.entryUnderlyingZone}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-400">Option Order Limit</span>
                  <span className="font-mono text-slate-100 text-right">
                    {analysis.recommendedTrade.entryOptionLimit}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-400">Profit Target Exit</span>
                  <span className="font-mono text-emerald-400 text-right">
                    {analysis.recommendedTrade.profitTargetRule}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-400">Hard Stop-Loss</span>
                  <span className="font-mono text-rose-400 text-right">
                    {analysis.recommendedTrade.stopLossRule}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-400">Time Stop</span>
                  <span className="font-mono text-amber-300 text-right">
                    {analysis.recommendedTrade.timeStopRule}
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-800/60 text-[11px] text-slate-400">
                  Risk Note: {analysis.recommendedTrade.maxRiskNote}
                </div>
              </div>

              <div className="p-4 bg-slate-900/40">
                <button
                  type="button"
                  onClick={() =>
                    onLoadRecommendedStrategy(
                      analysis.recommendedTrade.strategyId,
                      analysis.automationSignal.legs
                    )
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors"
                >
                  Inspect Legs &amp; Loss Anatomy in Options Lab
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Webhook JSON Payload */}
            <div className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
                <span className="text-xs font-semibold text-slate-200">
                  Automated Execution Webhook JSON
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyPayload}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded transition-colors"
                  >
                    {copiedPayload ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    {copiedPayload ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={handleTestWebhook}
                    disabled={dispatching}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-300 hover:text-white bg-blue-600/20 hover:bg-blue-600 border border-blue-500/30 rounded transition-colors"
                  >
                    <Send className="w-3 h-3" />
                    Test Dispatch
                  </button>
                </div>
              </div>
              <pre className="p-4 text-[11px] font-mono text-slate-300 overflow-x-auto max-h-64 leading-relaxed bg-slate-950/60">
                {JSON.stringify(analysis.automationSignal, null, 2)}
              </pre>
              {dispatchResult && (
                <div className="px-4 py-2 bg-emerald-500/10 border-t border-emerald-500/30 text-[11px] font-mono text-emerald-300">
                  {dispatchResult}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
