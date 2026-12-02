import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  ArrowRightLeft,
  ArrowUpRight,
  Copy,
  Check,
  Minus,
} from 'lucide-react';
import {
  buildAllStrategySummaries,
  buildOrderTicketText,
  evaluateProbabilityChecklist,
  evaluateStrategy,
  formatOccFromLeg,
  STRATEGY_TEMPLATES,
} from '../lib/optionsMath.ts';
import type {
  Candle,
  ExpirationCycle,
  StockQuote,
  StrategyLeg,
  StrategyPresetId,
} from '../types/market.ts';
import { PayoffDiagram } from './PayoffDiagram.tsx';

interface OptionsLabProps {
  quote: StockQuote;
  candles: Candle[];
  expirations: ExpirationCycle[];
  activePreset: StrategyPresetId;
  legs: StrategyLeg[];
  onSelectPreset: (presetId: StrategyPresetId) => void;
  onUpdateLegs: (legs: StrategyLeg[]) => void;
  onOpenChain: () => void;
}

const PRESET_ORDER: StrategyPresetId[] = [
  'poor-mans-covered-call',
  'poor-mans-covered-put',
  'bull-put-credit',
  'bear-call-credit',
  'cash-secured-put',
  'jade-lizard',
  'short-strangle',
  'iron-condor',
  'iron-butterfly',
  'long-call-butterfly',
  'broken-wing-butterfly',
  'bull-call-debit',
  'bear-put-debit',
  'long-call',
  'long-put',
  'call-ratio-backspread',
  'long-straddle',
  'long-strangle',
  'reverse-iron-condor',
  'calendar-spread',
  'double-diagonal',
  'risk-reversal',
];

type CategoryFilter =
  | 'All'
  | 'Income / Credit'
  | 'Directional / Debit'
  | 'Volatility / Neutral'
  | 'Term Structure';

const CATEGORIES: CategoryFilter[] = [
  'All',
  'Term Structure',
  'Income / Credit',
  'Directional / Debit',
  'Volatility / Neutral',
];

export const OptionsLab: React.FC<OptionsLabProps> = ({
  quote,
  candles,
  expirations,
  activePreset,
  legs,
  onSelectPreset,
  onUpdateLegs,
  onOpenChain,
}) => {
  const [daysElapsed, setDaysElapsed] = useState(0);
  const [ivShiftPct, setIvShiftPct] = useState(0);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('All');
  const [maxCapitalMode, setMaxCapitalMode] = useState<
    'all' | '250' | '500' | '1000' | '2500' | 'custom'
  >('all');
  const [customCapitalLimit, setCustomCapitalLimit] = useState(750);
  const [minRrFilter, setMinRrFilter] = useState<number>(0);
  const [matrixVerifiedOnly, setMatrixVerifiedOnly] = useState<boolean>(false);
  const [matrixSort, setMatrixSort] = useState<
    'minInvestment' | 'riskReward' | 'maxRoi' | 'pop'
  >('minInvestment');

  const [copyTab, setCopyTab] = useState<'ticket' | 'webhook' | 'markdown'>('ticket');
  const [copiedTicket, setCopiedTicket] = useState(false);

  const maxDte = useMemo(
    () => (legs.length ? Math.min(...legs.map((l) => l.dte)) : 30),
    [legs]
  );

  const visiblePresets = useMemo(
    () =>
      PRESET_ORDER.filter((pid) =>
        categoryFilter === 'All'
          ? true
          : STRATEGY_TEMPLATES[pid].category === categoryFilter
      ),
    [categoryFilter]
  );

  const evaluation = useMemo(
    () => evaluateStrategy(legs, quote, daysElapsed, ivShiftPct),
    [legs, quote, daysElapsed, ivShiftPct]
  );

  const probabilityAudit = useMemo(
    () => evaluateProbabilityChecklist(legs, quote, evaluation, activePreset),
    [legs, quote, evaluation, activePreset]
  );

  const allStrategyRows = useMemo(
    () => buildAllStrategySummaries(quote, expirations),
    [quote, expirations]
  );

  const filteredMatrixRows = useMemo(() => {
    const cap =
      maxCapitalMode === 'all'
        ? Infinity
        : maxCapitalMode === 'custom'
          ? customCapitalLimit
          : Number(maxCapitalMode);

    return allStrategyRows
      .filter((row) => {
        if (categoryFilter !== 'All' && row.category !== categoryFilter) return false;
        if (matrixVerifiedOnly && row.auditVerdict !== 'HIGH-PROBABILITY CONFIRMED') return false;
        if (row.minInvestment > cap) return false;
        const rrVal = row.riskRewardRatio !== null ? row.riskRewardRatio : 99;
        if (minRrFilter > 0 && rrVal < minRrFilter) return false;
        return true;
      })
      .sort((a, b) => {
        if (matrixSort === 'minInvestment') return a.minInvestment - b.minInvestment;
        if (matrixSort === 'pop') return b.pop - a.pop;
        if (matrixSort === 'maxRoi') {
          const roiA = a.maxRoiPct !== null ? a.maxRoiPct : 9999;
          const roiB = b.maxRoiPct !== null ? b.maxRoiPct : 9999;
          return roiB - roiA;
        }
        const rrA = a.riskRewardRatio !== null ? a.riskRewardRatio : 99;
        const rrB = b.riskRewardRatio !== null ? b.riskRewardRatio : 99;
        return rrB - rrA;
      });
  }, [allStrategyRows, categoryFilter, matrixVerifiedOnly, maxCapitalMode, customCapitalLimit, minRrFilter, matrixSort]);

  const lowestCapitalRow = useMemo(() => {
    if (!allStrategyRows.length) return null;
    return [...allStrategyRows].sort((a, b) => a.minInvestment - b.minInvestment)[0];
  }, [allStrategyRows]);

  const meta = STRATEGY_TEMPLATES[activePreset] ?? STRATEGY_TEMPLATES.custom;

  const findContract = (expDate: string, type: 'call' | 'put', strike: number) => {
    const cycle = expirations.find((e) => e.date === expDate) ?? expirations[0];
    if (!cycle) return null;
    const pool = type === 'call' ? cycle.calls : cycle.puts;
    return (
      pool.find((c) => c.strike === strike) ??
      pool.reduce((prev, curr) =>
        Math.abs(curr.strike - strike) < Math.abs(prev.strike - strike) ? curr : prev
      )
    );
  };

  const handleLegChange = (
    idx: number,
    patch: Partial<Pick<StrategyLeg, 'action' | 'type' | 'strike' | 'expiration' | 'qty'>>
  ) => {
    const updated = legs.map((leg, i) => {
      if (i !== idx) return leg;
      const nextAction = patch.action ?? leg.action;
      const nextType = patch.type ?? leg.type;
      const nextExp = patch.expiration ?? leg.expiration;
      const nextStrike = patch.strike ?? leg.strike;
      const nextQty = Math.max(1, patch.qty ?? leg.qty);
      const contract = findContract(nextExp, nextType, nextStrike);

      return {
        ...leg,
        action: nextAction,
        type: nextType,
        expiration: contract?.expiration ?? nextExp,
        dte: contract?.dte ?? leg.dte,
        strike: contract?.strike ?? nextStrike,
        qty: nextQty,
        price: contract?.mid ?? leg.price,
        iv: contract?.iv ?? leg.iv,
        delta: contract?.delta ?? leg.delta,
        gamma: contract?.gamma ?? leg.gamma,
        theta: contract?.theta ?? leg.theta,
        vega: contract?.vega ?? leg.vega,
      };
    });
    onUpdateLegs(updated);
  };

  const handleNudgeStrike = (idx: number, direction: -1 | 1) => {
    const leg = legs[idx];
    if (!leg) return;
    const cycle = expirations.find((e) => e.date === leg.expiration) ?? expirations[0];
    if (!cycle) return;
    const pool = leg.type === 'call' ? cycle.calls : cycle.puts;
    const curIdx = pool.findIndex((c) => c.strike === leg.strike);
    if (curIdx === -1) return;
    const targetIdx = Math.max(0, Math.min(pool.length - 1, curIdx + direction));
    if (targetIdx !== curIdx) {
      handleLegChange(idx, { strike: pool[targetIdx].strike });
    }
  };

  const handleScaleAllLegs = (multiplier: number) => {
    if (!legs.length) return;
    const minQty = Math.min(...legs.map((l) => l.qty));
    const updated = legs.map((leg) => ({
      ...leg,
      qty: Math.max(1, Math.round((leg.qty / Math.max(1, minQty)) * multiplier)),
    }));
    onUpdateLegs(updated);
  };

  const handleAddLeg = () => {
    const cycle = expirations.find((e) => e.dte >= 25 && e.dte <= 50) ?? expirations[0];
    if (!cycle) return;
    const atmCall =
      cycle.calls.find((c) => c.strike >= quote.price) ??
      cycle.calls[Math.floor(cycle.calls.length / 2)];
    const newLeg: StrategyLeg = {
      id: `custom-${Date.now()}`,
      action: 'buy',
      type: 'call',
      strike: atmCall.strike,
      expiration: atmCall.expiration,
      dte: atmCall.dte,
      qty: 1,
      price: atmCall.mid,
      iv: atmCall.iv,
      delta: atmCall.delta,
      gamma: atmCall.gamma,
      theta: atmCall.theta,
      vega: atmCall.vega,
    };
    onUpdateLegs([...legs, newLeg]);
  };

  const handleRemoveLeg = (idx: number) => {
    onUpdateLegs(legs.filter((_, i) => i !== idx));
  };

  const formatMoney = (val: number | null, unlimitedLabel = 'Unlimited') => {
    if (val === null) return unlimitedLabel;
    const sign = val > 0 ? '+' : val < 0 ? '-' : '';
    return `${sign}$${Math.abs(val).toLocaleString(undefined, {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })}`;
  };

  // Price & Technical Context Mini-SVG (last 45 daily candles)
  const priceSpark = useMemo(() => {
    const recent = candles.slice(-45);
    if (recent.length < 2) return null;
    const w = 440;
    const h = 115;
    const padX = 12;
    const padY = 14;
    const allVals = [
      ...recent.map((c) => c.high),
      ...recent.map((c) => c.low),
      quote.ema20,
      quote.supportLevel,
      quote.resistanceLevel,
    ];
    const lo = Math.min(...allVals) * 0.995;
    const hi = Math.max(...allVals) * 1.005;
    const xS = (i: number) => padX + (i / (recent.length - 1)) * (w - padX * 2);
    const yS = (v: number) =>
      padY + (h - padY * 2) - ((v - lo) / Math.max(0.01, hi - lo)) * (h - padY * 2);

    const closePath = recent
      .map((c, i) => `${i === 0 ? 'M' : 'L'} ${xS(i).toFixed(1)} ${yS(c.close).toFixed(1)}`)
      .join(' ');
    return {
      w,
      h,
      closePath,
      emaY: yS(quote.ema20),
      supY: yS(quote.supportLevel),
      resY: yS(quote.resistanceLevel),
      lastY: yS(quote.price),
      lastX: xS(recent.length - 1),
    };
  }, [candles, quote]);

  // Copy-and-Paste Complete Package Generators
  const copyPayloadText = useMemo(() => {
    const isCredit = evaluation.netCashflowTotal >= 0;
    const orderType = isCredit ? 'NET CREDIT LIMIT' : 'NET DEBIT LIMIT';
    const limitPerSh = Math.abs(evaluation.netCashflowPerShare).toFixed(2);
    const profitTargetText = isCredit
      ? `Close at 50% max credit (+$${Math.round(Math.abs(evaluation.netCashflowTotal) * 0.5)})`
      : evaluation.maxProfit !== null
        ? `Scale out at 65% max profit (+$${Math.round(evaluation.maxProfit * 0.65)})`
        : 'Trail stop / scale at +50% ROI';
    const stopLossText = isCredit
      ? `2x credit stop (-$${Math.round(Math.abs(evaluation.netCashflowTotal) * 2)}) or close at 21 DTE`
      : `Cut at 45% of debit (-$${Math.round(evaluation.minInvestment * 0.45)}) or support break`;

    if (copyTab === 'webhook') {
      return JSON.stringify(
        {
          symbol: quote.symbol,
          strategy: meta.name,
          strategyId: activePreset,
          auditVerdict: probabilityAudit.verdict,
          auditScore: `${probabilityAudit.passedCount}/${probabilityAudit.totalCount}`,
          orderType: isCredit ? 'NET_CREDIT_LIMIT' : 'NET_DEBIT_LIMIT',
          limitPricePerShare: Number(limitPerSh),
          minInvestmentDollars: evaluation.minInvestment,
          investmentType: evaluation.investmentType,
          maxProfitDollars: evaluation.maxProfit,
          maxLossDollars: evaluation.maxLoss,
          breakevens: evaluation.breakevens,
          probabilityOfProfitPct: evaluation.pop,
          riskRewardRatio: evaluation.riskRewardRatio,
          exitRules: {
            profitTarget: profitTargetText,
            stopLoss: stopLossText,
            timeStopDte: maxDte >= 21 ? 21 : Math.max(7, Math.floor(maxDte / 2)),
          },
          legs: legs.map((l) => ({
            occSymbol: formatOccFromLeg(quote.symbol, l),
            action: l.action.toUpperCase(),
            type: l.type.toUpperCase(),
            strike: l.strike,
            expiration: l.expiration,
            dte: l.dte,
            qty: l.qty,
            mid: l.price,
            delta: l.delta,
          })),
        },
        null,
        2
      );
    }

    if (copyTab === 'markdown') {
      const legLines = legs
        .map(
          (l) =>
            `- **${l.action.toUpperCase()} ${l.qty}x** \`${formatOccFromLeg(quote.symbol, l)}\` (${l.expiration} $${l.strike} ${l.type.toUpperCase()}) @ $${l.price.toFixed(2)} | Δ ${l.delta}`
        )
        .join('\n');
      return [
        `### ${quote.symbol} — ${meta.name} (${probabilityAudit.verdict})`,
        `- **Spot:** $${quote.price.toFixed(2)} | **IV30:** ${quote.iv30}% | **IV Rank:** ${quote.ivRank} | **RSI(14):** ${quote.rsi14}`,
        `- **Order:** ${orderType} @ $${limitPerSh}/sh (${formatMoney(evaluation.netCashflowTotal)})`,
        `- **Min Investment:** $${evaluation.minInvestment.toLocaleString()} (${evaluation.investmentType})`,
        `- **Max Profit:** ${formatMoney(evaluation.maxProfit, 'Uncapped')} | **Max Loss:** ${formatMoney(evaluation.maxLoss, 'Uncapped')} | **R:R:** ${evaluation.riskRewardRatio !== null ? `${evaluation.riskRewardRatio}x` : 'Uncapped'}`,
        `- **Breakevens:** ${evaluation.breakevens.map((b) => `$${b.toFixed(2)}`).join(' / ') || 'None'} | **PoP:** ${evaluation.pop.toFixed(1)}%`,
        '',
        '#### Legs',
        legLines,
        '',
        '#### Entry & Exit Plan',
        `- **Take Profit:** ${profitTargetText}`,
        `- **Stop Loss:** ${stopLossText}`,
        `- **Primary Failure Mode:** ${evaluation.failureModes[0]?.title ?? 'Defined spread risk'}`,
      ].join('\n');
    }

    // Default: Plain-Text Verified Order Ticket
    return buildOrderTicketText(quote, meta.name, legs, evaluation, probabilityAudit);
  }, [copyTab, quote, meta, activePreset, probabilityAudit, evaluation, legs, maxDte]);

  const handleCopyTicket = async () => {
    await navigator.clipboard.writeText(copyPayloadText);
    setCopiedTicket(true);
    setTimeout(() => setCopiedTicket(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Strategy Template Selector Strip */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">
              01. Strategy Mechanics &amp; Multi-Leg Builder
            </h2>
            <p className="text-xs text-slate-400">
              Read the mechanics before anyone&apos;s opinion · 22 structures with live probability verification &amp; copy-paste execution
            </p>
          </div>
          <div className="text-xs text-slate-400">
            <span>{meta.category}</span>
            <span className="mx-2 text-slate-600">·</span>
            <span>Bias: {meta.bias}</span>
            <span className="mx-2 text-slate-600">·</span>
            <span>Ideal Regime: {meta.idealIvRegime}</span>
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-xl p-2.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
            <div className="flex flex-wrap items-center gap-1">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    categoryFilter === cat
                      ? 'bg-slate-800 text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <span className="text-[11px] font-mono text-slate-500">
              {visiblePresets.length} structures
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {visiblePresets.map((pid) => {
              const tpl = STRATEGY_TEMPLATES[pid];
              const isActive = activePreset === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => {
                    setDaysElapsed(0);
                    setIvShiftPct(0);
                    onSelectPreset(pid);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/70'
                  }`}
                >
                  {tpl.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Key Risk Parameters KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 bg-[#111827] border border-slate-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-800/80">
        <div className="p-4">
          <div className="text-xs text-slate-400">Min. Investment</div>
          <div className="mt-1 text-base font-mono font-semibold tabular-nums text-sky-300">
            ${evaluation.minInvestment.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
            {evaluation.investmentType}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">
            {evaluation.netCashflowTotal >= 0 ? 'Net Credit' : 'Net Debit'}
          </div>
          <div
            className={`mt-1 text-base font-mono font-semibold tabular-nums ${
              evaluation.netCashflowTotal >= 0 ? 'text-emerald-400' : 'text-slate-100'
            }`}
          >
            {formatMoney(evaluation.netCashflowTotal)}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            ${Math.abs(evaluation.netCashflowPerShare).toFixed(2)}/sh
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Max Profit</div>
          <div className="mt-1 text-base font-mono font-semibold tabular-nums text-emerald-400">
            {formatMoney(evaluation.maxProfit, 'Unlimited')}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {evaluation.maxRoiPct !== null ? `${evaluation.maxRoiPct}% max ROI` : 'Uncapped'}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Max Loss</div>
          <div className="mt-1 text-base font-mono font-semibold tabular-nums text-rose-400">
            {formatMoney(evaluation.maxLoss, 'Uncapped')}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {evaluation.maxLoss === null ? 'Tail risk alert' : 'Capital at risk'}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Breakeven(s)</div>
          <div className="mt-1 text-sm font-mono font-semibold tabular-nums text-amber-300 truncate">
            {evaluation.breakevens.length
              ? evaluation.breakevens.map((b) => `$${b.toFixed(2)}`).join(' / ')
              : 'None'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">At expiration</div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Prob. of Profit</div>
          <div className="mt-1 text-base font-mono font-semibold tabular-nums text-slate-100">
            {evaluation.pop.toFixed(1)}%
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            EV: {formatMoney(evaluation.expectedValue)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Reward / Risk</div>
          <div className="mt-1 text-base font-mono font-semibold tabular-nums text-slate-100">
            {evaluation.riskRewardRatio !== null ? `${evaluation.riskRewardRatio}x` : 'Asymmetric'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Max profit / risk</div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Net Greeks (100sh)</div>
          <div className="mt-1 text-xs font-mono tabular-nums text-slate-200 space-y-0.5">
            <div className="flex justify-between">
              <span className="text-slate-500">Δ {evaluation.netDelta}</span>
              <span className={evaluation.netTheta >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                Θ {evaluation.netTheta >= 0 ? `+${evaluation.netTheta}` : evaluation.netTheta}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Γ {evaluation.netGamma}</span>
              <span className="text-slate-300">ν {evaluation.netVega}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Pre-Trade Probability Verdict & Quick Copy Bar */}
      <div className="bg-[#111827] border border-slate-800 rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span
            className={`font-mono font-semibold ${
              probabilityAudit.verdict === 'HIGH-PROBABILITY CONFIRMED'
                ? 'text-emerald-400'
                : probabilityAudit.verdict === 'CONDITIONAL — REVIEW CAUTIONS'
                  ? 'text-amber-300'
                  : 'text-rose-400'
            }`}
          >
            {probabilityAudit.verdict} ({probabilityAudit.passedCount}/{probabilityAudit.totalCount})
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-300">
            Primary Loss Risk:{' '}
            <strong className="text-slate-100 font-medium">
              {evaluation.failureModes[0]?.title ?? 'Defined spread risk'}
            </strong>
          </span>
        </div>

        <button
          type="button"
          onClick={handleCopyTicket}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          {copiedTicket ? (
            <Check className="w-3.5 h-3.5 text-emerald-200" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
          {copiedTicket ? 'Copied Trade Ticket' : 'Copy Verified Trade Ticket'}
        </button>
      </div>

      {/* Main 2-Column Split: Payoff/Heatmap + Legs + Ticket (Left 7/12) | Audit & Loss Anatomy (Right 5/12) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-6">
          <PayoffDiagram
            evaluation={evaluation}
            legs={legs}
            quote={quote}
            daysElapsed={daysElapsed}
            maxDte={maxDte}
            ivShiftPct={ivShiftPct}
            onDaysElapsedChange={setDaysElapsed}
            onIvShiftChange={setIvShiftPct}
          />

          {/* Editable Multi-Leg Structure Table */}
          <div className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-800/80">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  03. Active Legs &amp; Quick Strike Nudge
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Scale contract size or nudge strikes by 1 step to tune PoP and breakevens
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-0.5 bg-slate-900 border border-slate-800 rounded-lg">
                  {[1, 2, 5, 10].map((mult) => (
                    <button
                      key={mult}
                      type="button"
                      onClick={() => handleScaleAllLegs(mult)}
                      className="px-2 py-1 text-[11px] font-mono text-slate-300 hover:text-white hover:bg-slate-800 rounded transition-colors"
                    >
                      {mult}x
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onOpenChain}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  Chain
                </button>
                <button
                  type="button"
                  onClick={handleAddLeg}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Leg
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800/80 text-[11px] font-medium text-slate-400 bg-slate-900/40">
                    <th className="py-2.5 px-4">Side</th>
                    <th className="py-2.5 px-2">Type</th>
                    <th className="py-2.5 px-2">Expiration</th>
                    <th className="py-2.5 px-2">Strike (±Nudge)</th>
                    <th className="py-2.5 px-2 text-right">Qty</th>
                    <th className="py-2.5 px-2 text-right">Mid</th>
                    <th className="py-2.5 px-2 text-right">Delta</th>
                    <th className="py-2.5 px-2 text-right">Theta</th>
                    <th className="py-2.5 px-4 text-right">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-xs font-mono tabular-nums">
                  {legs.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400 font-sans">
                        No option legs configured. Select a preset above or click &ldquo;Add Leg&rdquo;.
                      </td>
                    </tr>
                  ) : (
                    legs.map((leg, idx) => {
                      const cycle =
                        expirations.find((e) => e.date === leg.expiration) ?? expirations[0];
                      const strikes = cycle
                        ? (leg.type === 'call' ? cycle.calls : cycle.puts).map((c) => c.strike)
                        : [leg.strike];
                      const signedDelta = (leg.action === 'buy' ? 1 : -1) * leg.delta * leg.qty;
                      const signedTheta = (leg.action === 'buy' ? 1 : -1) * leg.theta * leg.qty;

                      return (
                        <tr key={leg.id} className="hover:bg-slate-800/40 transition-colors">
                          <td className="py-2 px-4">
                            <button
                              type="button"
                              onClick={() =>
                                handleLegChange(idx, {
                                  action: leg.action === 'buy' ? 'sell' : 'buy',
                                })
                              }
                              className={`px-2 py-1 rounded text-[11px] font-sans font-semibold transition-colors ${
                                leg.action === 'buy'
                                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                  : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                              }`}
                            >
                              {leg.action === 'buy' ? 'Buy' : 'Sell'}
                            </button>
                          </td>
                          <td className="py-2 px-2">
                            <select
                              value={leg.type}
                              onChange={(e) =>
                                handleLegChange(idx, {
                                  type: e.target.value as 'call' | 'put',
                                })
                              }
                              className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200 font-sans text-xs focus:outline-none focus:border-blue-500"
                            >
                              <option value="call">Call</option>
                              <option value="put">Put</option>
                            </select>
                          </td>
                          <td className="py-2 px-2">
                            <select
                              value={leg.expiration}
                              onChange={(e) =>
                                handleLegChange(idx, { expiration: e.target.value })
                              }
                              className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200 text-xs focus:outline-none focus:border-blue-500"
                            >
                              {expirations.map((exp) => (
                                <option key={exp.date} value={exp.date}>
                                  {exp.date} ({exp.dte}d)
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-2">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleNudgeStrike(idx, -1)}
                                title="Lower strike by 1 increment"
                                className="p-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded text-slate-400 hover:text-white"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <select
                                value={leg.strike}
                                onChange={(e) =>
                                  handleLegChange(idx, { strike: Number(e.target.value) })
                                }
                                className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100 font-semibold text-xs focus:outline-none focus:border-blue-500"
                              >
                                {strikes.map((k) => (
                                  <option key={k} value={k}>
                                    ${k.toFixed(2)}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => handleNudgeStrike(idx, 1)}
                                title="Raise strike by 1 increment"
                                className="p-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded text-slate-400 hover:text-white"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="py-2 px-2 text-right">
                            <input
                              type="number"
                              min={1}
                              max={50}
                              value={leg.qty}
                              onChange={(e) =>
                                handleLegChange(idx, { qty: Number(e.target.value) || 1 })
                              }
                              className="w-12 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-right text-slate-100 text-xs focus:outline-none focus:border-blue-500"
                            />
                          </td>
                          <td className="py-2 px-2 text-right text-slate-200">
                            ${leg.price.toFixed(2)}
                          </td>
                          <td className="py-2 px-2 text-right text-slate-300">
                            {signedDelta >= 0 ? `+${signedDelta.toFixed(2)}` : signedDelta.toFixed(2)}
                          </td>
                          <td
                            className={`py-2 px-2 text-right ${
                              signedTheta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {signedTheta >= 0 ? `+${signedTheta.toFixed(2)}` : signedTheta.toFixed(2)}
                          </td>
                          <td className="py-2 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveLeg(idx)}
                              aria-label="Remove leg"
                              className="p-1.5 text-slate-500 hover:text-rose-400 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Copy-and-Paste Execution Package */}
          <div className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-800/80">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  04. Copy-and-Paste Execution Package
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Complete broker order sheet, OCC symbols, stop/target rules, and bot webhook JSON ready to copy
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 p-0.5 bg-slate-900 border border-slate-800 rounded-lg">
                  {([
                    ['ticket', 'Order Ticket'],
                    ['webhook', 'Webhook JSON'],
                    ['markdown', 'Trade Journal'],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setCopyTab(key)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                        copyTab === key
                          ? 'bg-slate-800 text-slate-100'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleCopyTicket}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {copiedTicket ? (
                    <Check className="w-3.5 h-3.5 text-emerald-200" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedTicket ? 'Copied!' : 'Copy Package'}
                </button>
              </div>
            </div>
            <pre className="p-4 text-[11px] font-mono text-slate-200 bg-slate-950/70 overflow-x-auto leading-relaxed">
              {copyPayloadText}
            </pre>
          </div>
        </div>

        {/* Right Column (5/12): Live High-Probability Verification + Price Context + Loss Anatomy */}
        <div className="xl:col-span-5 space-y-6">
          {/* Live Automated High-Probability Audit */}
          <div className="bg-[#111827] border border-slate-800 rounded-xl divide-y divide-slate-800/80">
            <div className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-100">
                  05. Live High-Probability Audit
                </h3>
                <span
                  className={`text-xs font-mono font-semibold ${
                    probabilityAudit.verdict === 'HIGH-PROBABILITY CONFIRMED'
                      ? 'text-emerald-400'
                      : probabilityAudit.verdict === 'CONDITIONAL — REVIEW CAUTIONS'
                        ? 'text-amber-300'
                        : 'text-rose-400'
                  }`}
                >
                  {probabilityAudit.verdict}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Automated pre-trade verification across your active legs ({probabilityAudit.passedCount}/{probabilityAudit.totalCount} mechanics checks passed)
              </p>
            </div>

            <div className="p-5 space-y-3.5 divide-y divide-slate-800/60">
              {probabilityAudit.items.map((item, idx) => (
                <div key={item.id} className={idx > 0 ? 'pt-3.5' : ''}>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-100">{item.label}</span>
                    <span
                      className={`font-mono text-[11px] font-semibold uppercase ${
                        item.status === 'pass'
                          ? 'text-emerald-400'
                          : item.status === 'caution'
                            ? 'text-amber-300'
                            : 'text-rose-400'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-slate-200">{item.actualValue}</span>
                    <span className="text-slate-500">Rule: {item.targetRule}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400 leading-relaxed">{item.explanation}</p>
                </div>
              ))}
            </div>

            {/* 45-Day Price & Technical Entry/Exit Context */}
            {priceSpark && (
              <div className="p-5">
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-semibold text-slate-200">
                    45-Day Spot vs. Support / Resistance / EMA20
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    Sup ${quote.supportLevel.toFixed(2)} · Res ${quote.resistanceLevel.toFixed(2)}
                  </span>
                </div>
                <svg viewBox={`0 0 ${priceSpark.w} ${priceSpark.h}`} className="w-full h-28">
                  <line
                    x1={12}
                    y1={priceSpark.resY}
                    x2={priceSpark.w - 12}
                    y2={priceSpark.resY}
                    stroke="#F43F5E"
                    strokeOpacity={0.4}
                    strokeDasharray="3 3"
                  />
                  <line
                    x1={12}
                    y1={priceSpark.emaY}
                    x2={priceSpark.w - 12}
                    y2={priceSpark.emaY}
                    stroke="#F59E0B"
                    strokeOpacity={0.55}
                    strokeDasharray="2 3"
                  />
                  <line
                    x1={12}
                    y1={priceSpark.supY}
                    x2={priceSpark.w - 12}
                    y2={priceSpark.supY}
                    stroke="#10B981"
                    strokeOpacity={0.4}
                    strokeDasharray="3 3"
                  />
                  <path
                    d={priceSpark.closePath}
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth={2}
                  />
                  <circle
                    cx={priceSpark.lastX}
                    cy={priceSpark.lastY}
                    r={3.5}
                    fill="#38BDF8"
                  />
                </svg>
              </div>
            )}
          </div>

          {/* Mechanics-First Loss Anatomy */}
          <div className="bg-[#111827] border border-slate-800 rounded-xl divide-y divide-slate-800/80">
            <div className="p-5">
              <h3 className="text-sm font-semibold text-slate-100">
                06. How This Structure Loses Money
              </h3>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                {meta.structuralEdge}
              </p>
            </div>

            <div className="p-5 space-y-4">
              <div className="text-xs font-medium text-slate-300">
                Exact Mechanical Failure Modes ({evaluation.failureModes.length} Active Risks)
              </div>
              <div className="space-y-4 divide-y divide-slate-800/60">
                {evaluation.failureModes.map((mode, idx) => (
                  <div key={mode.id} className={idx > 0 ? 'pt-4' : ''}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-100">
                        {idx + 1}. {mode.title}
                      </span>
                      <span
                        className={`text-[11px] font-medium whitespace-nowrap ${
                          mode.severity === 'catastrophic'
                            ? 'text-rose-400'
                            : mode.severity === 'moderate'
                              ? 'text-amber-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {mode.severity === 'catastrophic'
                          ? 'Uncapped Risk'
                          : mode.severity === 'moderate'
                            ? 'Moderate Risk'
                            : 'Bounded Risk'}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] font-mono text-amber-300/90">
                      Trigger: {mode.triggerCondition}
                    </div>
                    <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                      {mode.mechanism}
                    </p>
                    <p className="mt-1.5 text-xs text-emerald-300/90 leading-relaxed">
                      Mitigation: {mode.mitigation}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 space-y-3">
              <div className="text-xs font-semibold text-slate-100">
                Mechanical Entry &amp; Exit Rules
              </div>
              <ul className="space-y-1.5 text-xs text-slate-300">
                {meta.entryRules.map((rule, i) => (
                  <li key={`e-${i}`} className="flex gap-2">
                    <span className="font-mono text-slate-500">E{i + 1}.</span>
                    <span className="leading-relaxed">{rule}</span>
                  </li>
                ))}
                {meta.exitRules.map((rule, i) => (
                  <li key={`x-${i}`} className="flex gap-2 text-slate-400">
                    <span className="font-mono text-amber-400/80">X{i + 1}.</span>
                    <span className="leading-relaxed">{rule}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* Section 07: Minimum Investment & Potential Risk/Reward Matrix Across All 22 Structures */}
      <div className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              07. Minimum Investment &amp; Potential Risk / Reward Matrix ({quote.symbol})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Compare exact 1-contract minimum capital required across all 22 strategies and filter by your potential reward-to-risk threshold
            </p>
          </div>

          {lowestCapitalRow && (
            <div className="text-xs font-mono tabular-nums text-slate-300">
              Lowest Entry on {quote.symbol}:{' '}
              <button
                type="button"
                onClick={() => {
                  setDaysElapsed(0);
                  setIvShiftPct(0);
                  onSelectPreset(lowestCapitalRow.id);
                }}
                className="text-sky-300 hover:text-sky-200 underline underline-offset-2 font-semibold"
              >
                {lowestCapitalRow.name} (${lowestCapitalRow.minInvestment.toLocaleString()})
              </button>
            </div>
          )}
        </div>

        {/* Filter & Sort Controls */}
        <div className="px-5 py-3 bg-slate-900/50 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
              <span className="px-2 text-[11px] text-slate-500">Max Capital:</span>
              {([
                ['all', 'Any'],
                ['250', '≤ $250'],
                ['500', '≤ $500'],
                ['1000', '≤ $1,000'],
                ['2500', '≤ $2,500'],
                ['custom', 'Custom'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMaxCapitalMode(key)}
                  className={`px-2.5 py-1 text-xs font-mono rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    maxCapitalMode === key
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
              {maxCapitalMode === 'custom' && (
                <input
                  type="number"
                  min={50}
                  step={50}
                  value={customCapitalLimit}
                  onChange={(e) => setCustomCapitalLimit(Number(e.target.value) || 50)}
                  aria-label="Custom max investment dollars"
                  className="w-20 ml-1 bg-slate-950 border border-slate-700 rounded px-2 py-0.5 text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
              <span className="px-2 text-[11px] text-slate-500">Min R:R:</span>
              {([
                [0, 'Any'],
                [0.4, '≥ 0.4x'],
                [0.75, '≥ 0.75x'],
                [1.0, '≥ 1.0x'],
                [1.5, '≥ 1.5x'],
                [2.0, '≥ 2.0x'],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setMinRrFilter(val)}
                  className={`px-2.5 py-1 text-xs font-mono rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    minRrFilter === val
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMatrixVerifiedOnly((v) => !v)}
              className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                matrixVerifiedOnly
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-slate-900 text-slate-400 hover:text-slate-200 border-slate-700'
              }`}
            >
              {matrixVerifiedOnly ? 'Confirmed High-Prob Only' : 'All Audit States'}
            </button>

            <span className="text-[11px] text-slate-400 ml-1">Sort by:</span>
            <select
              value={matrixSort}
              onChange={(e) =>
                setMatrixSort(
                  e.target.value as 'minInvestment' | 'riskReward' | 'maxRoi' | 'pop'
                )
              }
              className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
            >
              <option value="minInvestment">Lowest Min. Investment</option>
              <option value="riskReward">Highest Reward / Risk</option>
              <option value="maxRoi">Highest Max ROI %</option>
              <option value="pop">Highest Prob. of Profit</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] font-medium text-slate-400 bg-slate-900/40">
                <th className="py-2.5 px-4">Strategy Structure</th>
                <th className="py-2.5 px-3">Bias</th>
                <th className="py-2.5 px-3 text-right">Min. Investment</th>
                <th className="py-2.5 px-3">Capital Type</th>
                <th className="py-2.5 px-3 text-right">Max Profit</th>
                <th className="py-2.5 px-3 text-right">Max Loss</th>
                <th className="py-2.5 px-3 text-right">Reward / Risk</th>
                <th className="py-2.5 px-3 text-right">Max ROI</th>
                <th className="py-2.5 px-3 text-right">PoP</th>
                <th className="py-2.5 px-3">Prob. Audit</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-xs">
              {filteredMatrixRows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-slate-400">
                    No structures on {quote.symbol} match this maximum investment, risk/reward, or audit filter.
                  </td>
                </tr>
              ) : (
                filteredMatrixRows.map((row) => {
                  const isCurrent = row.id === activePreset;
                  return (
                    <tr
                      key={row.id}
                      className={`hover:bg-slate-800/40 transition-colors ${
                        isCurrent ? 'bg-blue-950/20' : ''
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-100">{row.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {row.category} · {row.legsCount} {row.legsCount === 1 ? 'leg' : 'legs'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`text-xs font-medium ${
                            row.bias === 'Bullish'
                              ? 'text-emerald-400'
                              : row.bias === 'Bearish'
                                ? 'text-rose-400'
                                : row.bias === 'Volatile'
                                  ? 'text-amber-300'
                                  : 'text-slate-300'
                          }`}
                        >
                          {row.bias}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-sky-300">
                        ${row.minInvestment.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-400">
                        {row.investmentType}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-400">
                        {formatMoney(row.maxProfit, 'Uncapped')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-400">
                        {formatMoney(row.maxLoss, 'Uncapped')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                        <span
                          className={
                            row.riskRewardRatio === null || row.riskRewardRatio >= 1
                              ? 'text-emerald-300'
                              : 'text-slate-200'
                          }
                        >
                          {row.riskRewardRatio !== null ? `${row.riskRewardRatio.toFixed(2)}x` : 'Uncapped'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-200">
                        {row.maxRoiPct !== null ? `${row.maxRoiPct}%` : 'Uncapped'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-200">
                        {row.pop.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">
                        <span
                          className={`font-semibold ${
                            row.auditVerdict === 'HIGH-PROBABILITY CONFIRMED'
                              ? 'text-emerald-400'
                              : row.auditVerdict === 'CONDITIONAL — REVIEW CAUTIONS'
                                ? 'text-amber-300'
                                : 'text-rose-400'
                          }`}
                        >
                          {row.auditPassed}/5{' '}
                          {row.auditVerdict === 'HIGH-PROBABILITY CONFIRMED'
                            ? 'CONFIRMED'
                            : row.auditVerdict === 'CONDITIONAL — REVIEW CAUTIONS'
                              ? 'CAUTION'
                              : 'FAIL'}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setDaysElapsed(0);
                            setIvShiftPct(0);
                            onSelectPreset(row.id);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                            isCurrent
                              ? 'bg-blue-600 text-white'
                              : 'text-blue-300 hover:text-white bg-blue-600/15 hover:bg-blue-600 border border-blue-500/30'
                          }`}
                        >
                          {isCurrent ? 'Active' : 'Inspect'}
                          {!isCurrent && <ArrowUpRight className="w-3 h-3" />}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
