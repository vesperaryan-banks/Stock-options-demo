import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type {
  ExpirationCycle,
  OptionContract,
  StockQuote,
} from '../types/market.ts';

interface ChainExplorerProps {
  quote: StockQuote;
  expirations: ExpirationCycle[];
  onAddLegFromChain: (contract: OptionContract, action: 'buy' | 'sell') => void;
}

export const ChainExplorer: React.FC<ChainExplorerProps> = ({
  quote,
  expirations,
  onAddLegFromChain,
}) => {
  const [selectedExpIdx, setSelectedExpIdx] = useState(Math.min(2, Math.max(0, expirations.length - 1)));
  const [strikeWindow, setStrikeWindow] = useState<'8' | '15' | 'all'>('8');
  const [lastAddedMsg, setLastAddedMsg] = useState<string | null>(null);

  const cycle = expirations[selectedExpIdx] ?? expirations[0];

  const rows = useMemo(() => {
    if (!cycle) return [];
    const pairs = cycle.calls.map((call, i) => ({
      strike: call.strike,
      call,
      put: cycle.puts[i],
    }));

    if (strikeWindow === 'all') return pairs;
    const limit = strikeWindow === '8' ? 8 : 15;
    let atmIdx = 0;
    let bestDist = Infinity;
    pairs.forEach((r, i) => {
      const d = Math.abs(r.strike - quote.price);
      if (d < bestDist) {
        bestDist = d;
        atmIdx = i;
      }
    });
    const start = Math.max(0, atmIdx - Math.floor(limit / 2));
    return pairs.slice(start, start + limit);
  }, [cycle, strikeWindow, quote.price]);

  const maxOi = useMemo(() => {
    if (!rows.length) return 1;
    return Math.max(
      ...rows.flatMap((r) => [r.call.openInterest, r.put?.openInterest ?? 0]),
      1
    );
  }, [rows]);

  // Volatility Skew SVG calculation
  const skewSvg = useMemo(() => {
    if (!rows.length) return { callPath: '', putPath: '', minIv: 0, maxIv: 100 };
    const ivs = rows.flatMap((r) => [r.call.iv * 100, (r.put?.iv ?? r.call.iv) * 100]);
    const minIv = Math.max(0, Math.min(...ivs) - 2);
    const maxIv = Math.max(...ivs) + 2;
    const w = 520;
    const h = 110;
    const padX = 32;
    const padY = 14;
    const xS = (i: number) => padX + (i / Math.max(1, rows.length - 1)) * (w - padX * 2);
    const yS = (iv: number) =>
      padY + (h - padY * 2) - ((iv - minIv) / Math.max(1, maxIv - minIv)) * (h - padY * 2);

    const callPath = rows
      .map((r, i) => `${i === 0 ? 'M' : 'L'} ${xS(i).toFixed(1)} ${yS(r.call.iv * 100).toFixed(1)}`)
      .join(' ');
    const putPath = rows
      .map(
        (r, i) =>
          `${i === 0 ? 'M' : 'L'} ${xS(i).toFixed(1)} ${yS((r.put?.iv ?? r.call.iv) * 100).toFixed(1)}`
      )
      .join(' ');
    return { callPath, putPath, minIv, maxIv };
  }, [rows]);

  const triggerAdd = (contract: OptionContract, action: 'buy' | 'sell') => {
    onAddLegFromChain(contract, action);
    setLastAddedMsg(
      `Added ${action.toUpperCase()} 1x ${contract.symbol} ${contract.expiration} $${contract.strike} ${contract.type.toUpperCase()} @ $${contract.mid.toFixed(2)}`
    );
  };

  if (!cycle) return null;

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            01. Live Options Chain &amp; Volatility Skew
          </h2>
          <p className="text-xs text-slate-400">
            Click Bid to Sell or Ask to Buy any contract directly into your Options Lab structure
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#111827] border border-slate-800 rounded-lg">
            {(['8', '15', 'all'] as const).map((win) => (
              <button
                key={win}
                type="button"
                onClick={() => setStrikeWindow(win)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  strikeWindow === win
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {win === 'all' ? 'All Strikes' : `${win} Strikes`}
              </button>
            ))}
          </div>

          <a
            href={`/api/market/chain/${encodeURIComponent(quote.symbol)}?dte=${cycle.dte}&format=csv`}
            download={`${quote.symbol}_${cycle.date}_chain.csv`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </a>
        </div>
      </div>

      {/* Expiration Cycle Selector */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
        {expirations.map((exp, idx) => {
          const active = idx === selectedExpIdx;
          return (
            <button
              key={exp.date}
              type="button"
              onClick={() => setSelectedExpIdx(idx)}
              className={`text-left px-3.5 py-2.5 rounded-xl border transition-colors ${
                active
                  ? 'bg-blue-600/15 border-blue-500/60 text-slate-100'
                  : 'bg-[#111827] border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="font-semibold">{exp.date}</span>
                <span className={active ? 'text-blue-300' : 'text-slate-500'}>{exp.dte}d</span>
              </div>
              <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-400">
                IV {exp.atmIv}% · ±${exp.expectedMove.toFixed(2)}
              </div>
            </button>
          );
        })}
      </div>

      {lastAddedMsg && (
        <div className="flex items-center justify-between px-4 py-2.5 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-xs text-emerald-300">
          <span className="font-mono">{lastAddedMsg}</span>
          <button
            type="button"
            onClick={() => setLastAddedMsg(null)}
            className="text-emerald-400 hover:text-emerald-200 font-medium"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Skew & Term Structure Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 bg-[#111827] border border-slate-800 rounded-xl p-4">
        <div className="lg:col-span-7">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-semibold text-slate-200">
              Volatility Skew Smile ({cycle.date} · {cycle.dte} DTE)
            </span>
            <span className="text-slate-400 font-mono">
              Put IV (Amber) vs Call IV (Sky)
            </span>
          </div>
          <svg viewBox="0 0 520 110" className="w-full h-28">
            <path d={skewSvg.putPath} fill="none" stroke="#F59E0B" strokeWidth={2} />
            <path d={skewSvg.callPath} fill="none" stroke="#38BDF8" strokeWidth={2} />
          </svg>
        </div>

        <div className="lg:col-span-5 flex flex-col justify-between border-t lg:border-t-0 lg:border-l border-slate-800 pt-3 lg:pt-0 lg:pl-5">
          <div className="text-xs font-semibold text-slate-200 mb-2">
            Cycle Summary &amp; Expected Move
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
            <div>
              <div className="text-slate-500 font-sans">ATM Implied Vol</div>
              <div className="text-slate-100 font-semibold mt-0.5">{cycle.atmIv}%</div>
            </div>
            <div>
              <div className="text-slate-500 font-sans">1σ Expected Move</div>
              <div className="text-blue-400 font-semibold mt-0.5">
                ±${cycle.expectedMove.toFixed(2)} (±{cycle.expectedMovePct}%)
              </div>
            </div>
            <div>
              <div className="text-slate-500 font-sans">Upper 1σ Pin</div>
              <div className="text-slate-200 mt-0.5">
                ${(quote.price + cycle.expectedMove).toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-slate-500 font-sans">Lower 1σ Pin</div>
              <div className="text-slate-200 mt-0.5">
                ${(quote.price - cycle.expectedMove).toFixed(2)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Split Calls | Strike | Puts Options Chain Table */}
      <div className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="bg-slate-900/70 border-b border-slate-800 text-[11px] font-semibold text-slate-300">
                <th colSpan={6} className="py-2 px-3 text-center border-r border-slate-800 text-emerald-400">
                  CALLS (Click Bid=Sell / Ask=Buy)
                </th>
                <th className="py-2 px-3 text-center bg-slate-900 text-slate-100">STRIKE</th>
                <th colSpan={6} className="py-2 px-3 text-center border-l border-slate-800 text-rose-400">
                  PUTS (Click Bid=Sell / Ask=Buy)
                </th>
              </tr>
              <tr className="border-b border-slate-800 text-[11px] text-slate-400 bg-slate-900/40">
                <th className="py-2 px-2">OI</th>
                <th className="py-2 px-2">IV</th>
                <th className="py-2 px-2">Delta</th>
                <th className="py-2 px-2">Theta</th>
                <th className="py-2 px-2">Bid</th>
                <th className="py-2 px-2 border-r border-slate-800">Ask</th>
                <th className="py-2 px-3 text-center bg-slate-900/80">Price</th>
                <th className="py-2 px-2 border-l border-slate-800">Bid</th>
                <th className="py-2 px-2">Ask</th>
                <th className="py-2 px-2">Theta</th>
                <th className="py-2 px-2">Delta</th>
                <th className="py-2 px-2">IV</th>
                <th className="py-2 px-2">OI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-xs font-mono tabular-nums">
              {rows.map(({ strike, call, put }) => {
                const isNearSpot = Math.abs(strike - quote.price) <= (rows[1]?.strike - rows[0]?.strike || 5) * 0.55;
                return (
                  <tr
                    key={strike}
                    className={`hover:bg-slate-800/50 transition-colors ${
                      isNearSpot ? 'bg-blue-950/20' : ''
                    }`}
                  >
                    {/* CALL SIDE */}
                    <td className={`py-2 px-2 ${call.inTheMoney ? 'bg-slate-900/50' : ''}`}>
                      <div className="flex items-center justify-end gap-1.5">
                        <span className="text-slate-400">{call.openInterest.toLocaleString()}</span>
                        <span
                          className="h-1.5 bg-emerald-500/40 rounded-sm"
                          style={{ width: `${Math.max(4, (call.openInterest / maxOi) * 28)}px` }}
                        />
                      </div>
                    </td>
                    <td className={`py-2 px-2 text-slate-300 ${call.inTheMoney ? 'bg-slate-900/50' : ''}`}>
                      {(call.iv * 100).toFixed(1)}%
                    </td>
                    <td className={`py-2 px-2 text-slate-300 ${call.inTheMoney ? 'bg-slate-900/50' : ''}`}>
                      {call.delta.toFixed(2)}
                    </td>
                    <td className={`py-2 px-2 text-slate-400 ${call.inTheMoney ? 'bg-slate-900/50' : ''}`}>
                      {call.theta.toFixed(2)}
                    </td>
                    <td className={`py-2 px-1.5 ${call.inTheMoney ? 'bg-slate-900/50' : ''}`}>
                      <button
                        type="button"
                        title="Sell Call at Bid"
                        onClick={() => triggerAdd(call, 'sell')}
                        className="px-1.5 py-0.5 rounded hover:bg-rose-500/20 text-slate-200 hover:text-rose-300 transition-colors"
                      >
                        {call.bid.toFixed(2)}
                      </button>
                    </td>
                    <td className={`py-2 px-1.5 border-r border-slate-800 ${call.inTheMoney ? 'bg-slate-900/50' : ''}`}>
                      <button
                        type="button"
                        title="Buy Call at Ask"
                        onClick={() => triggerAdd(call, 'buy')}
                        className="px-1.5 py-0.5 rounded hover:bg-emerald-500/20 text-slate-200 hover:text-emerald-300 transition-colors"
                      >
                        {call.ask.toFixed(2)}
                      </button>
                    </td>

                    {/* STRIKE */}
                    <td className="py-2 px-3 text-center font-semibold bg-slate-900/80 text-slate-100">
                      ${strike.toFixed(2)}
                    </td>

                    {/* PUT SIDE */}
                    {put && (
                      <>
                        <td className={`py-2 px-1.5 border-l border-slate-800 ${put.inTheMoney ? 'bg-slate-900/50' : ''}`}>
                          <button
                            type="button"
                            title="Sell Put at Bid"
                            onClick={() => triggerAdd(put, 'sell')}
                            className="px-1.5 py-0.5 rounded hover:bg-rose-500/20 text-slate-200 hover:text-rose-300 transition-colors"
                          >
                            {put.bid.toFixed(2)}
                          </button>
                        </td>
                        <td className={`py-2 px-1.5 ${put.inTheMoney ? 'bg-slate-900/50' : ''}`}>
                          <button
                            type="button"
                            title="Buy Put at Ask"
                            onClick={() => triggerAdd(put, 'buy')}
                            className="px-1.5 py-0.5 rounded hover:bg-emerald-500/20 text-slate-200 hover:text-emerald-300 transition-colors"
                          >
                            {put.ask.toFixed(2)}
                          </button>
                        </td>
                        <td className={`py-2 px-2 text-slate-400 ${put.inTheMoney ? 'bg-slate-900/50' : ''}`}>
                          {put.theta.toFixed(2)}
                        </td>
                        <td className={`py-2 px-2 text-slate-300 ${put.inTheMoney ? 'bg-slate-900/50' : ''}`}>
                          {put.delta.toFixed(2)}
                        </td>
                        <td className={`py-2 px-2 text-slate-300 ${put.inTheMoney ? 'bg-slate-900/50' : ''}`}>
                          {(put.iv * 100).toFixed(1)}%
                        </td>
                        <td className={`py-2 px-2 ${put.inTheMoney ? 'bg-slate-900/50' : ''}`}>
                          <div className="flex items-center justify-end gap-1.5">
                            <span
                              className="h-1.5 bg-rose-500/40 rounded-sm"
                              style={{ width: `${Math.max(4, (put.openInterest / maxOi) * 28)}px` }}
                            />
                            <span className="text-slate-400">{put.openInterest.toLocaleString()}</span>
                          </div>
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
