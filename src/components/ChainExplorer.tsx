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
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            01. Live Options Chain &amp; Volatility Skew
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Click Bid to Sell or Ask to Buy any contract directly into your Options Lab structure
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 vesper-card rounded-lg">
            {(['8', '15', 'all'] as const).map((win) => (
              <button
                key={win}
                type="button"
                onClick={() => setStrikeWindow(win)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  strikeWindow === win
                    ? 'vesper-btn-gold font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {win === 'all' ? 'All Strikes' : `${win} Strikes`}
              </button>
            ))}
          </div>

          <a
            href={`/api/market/chain/${encodeURIComponent(quote.symbol)}?dte=${cycle.dte}&format=csv`}
            download={`${quote.symbol}_${cycle.date}_chain.csv`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg vesper-btn-outline whitespace-nowrap shrink-0"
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
              style={
                active
                  ? {
                      backgroundColor: 'var(--bg-active-row)',
                      borderColor: 'var(--accent-gold)',
                    }
                  : undefined
              }
              className={`text-left px-3.5 py-2.5 rounded-xl border transition-colors ${
                active ? 'text-[var(--text-primary)]' : 'vesper-card text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                <span className="font-semibold">{exp.date}</span>
                <span style={{ color: active ? 'var(--accent-gold)' : 'var(--text-muted)' }}>
                  {exp.dte}d
                </span>
              </div>
              <div className="mt-1 text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
                IV {exp.atmIv}% · ±${exp.expectedMove.toFixed(2)}
              </div>
            </button>
          );
        })}
      </div>

      {lastAddedMsg && (
        <div
          style={{
            backgroundColor: 'var(--status-bullish-soft)',
            borderColor: 'var(--status-bullish)',
            color: 'var(--status-bullish)',
          }}
          className="flex items-center justify-between px-4 py-2.5 border rounded-lg text-xs"
        >
          <span className="font-mono">{lastAddedMsg}</span>
          <button
            type="button"
            onClick={() => setLastAddedMsg(null)}
            className="font-medium underline underline-offset-2"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Skew & Term Structure Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 vesper-card rounded-xl p-4">
        <div className="lg:col-span-7">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-semibold text-[var(--text-primary)]">
              Volatility Skew Smile ({cycle.date} · {cycle.dte} DTE)
            </span>
            <span className="text-[var(--text-secondary)] font-mono">
              Put IV (Gold) vs Call IV (Sky)
            </span>
          </div>
          <svg viewBox="0 0 520 110" className="w-full h-28">
            <path d={skewSvg.putPath} fill="none" stroke="var(--accent-gold)" strokeWidth={2} />
            <path d={skewSvg.callPath} fill="none" stroke="var(--accent-info)" strokeWidth={2} />
          </svg>
        </div>

        <div
          style={{ borderColor: 'var(--border-hairline)' }}
          className="lg:col-span-5 flex flex-col justify-between border-t lg:border-t-0 lg:border-l pt-3 lg:pt-0 lg:pl-5"
        >
          <div className="text-xs font-semibold text-[var(--text-primary)] mb-2">
            Cycle Summary &amp; Expected Move
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
            <div>
              <div className="text-[var(--text-muted)] font-sans">ATM Implied Vol</div>
              <div className="text-[var(--text-primary)] font-semibold mt-0.5">{cycle.atmIv}%</div>
            </div>
            <div>
              <div className="text-[var(--text-muted)] font-sans">1σ Expected Move</div>
              <div style={{ color: 'var(--accent-gold)' }} className="font-semibold mt-0.5">
                ±${cycle.expectedMove.toFixed(2)} (±{cycle.expectedMovePct}%)
              </div>
            </div>
            <div>
              <div className="text-[var(--text-muted)] font-sans">Upper 1σ Pin</div>
              <div className="text-[var(--text-primary)] mt-0.5">
                ${(quote.price + cycle.expectedMove).toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-[var(--text-muted)] font-sans">Lower 1σ Pin</div>
              <div className="text-[var(--text-primary)] mt-0.5">
                ${(quote.price - cycle.expectedMove).toFixed(2)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Split Calls | Strike | Puts Options Chain Table */}
      <div className="vesper-card rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr
                style={{ backgroundColor: 'var(--bg-recessed)', borderColor: 'var(--border-hairline)' }}
                className="border-b text-[11px] font-semibold text-[var(--text-primary)]"
              >
                <th
                  colSpan={6}
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--status-bullish)' }}
                  className="py-2 px-3 text-center border-r"
                >
                  CALLS (Click Bid=Sell / Ask=Buy)
                </th>
                <th className="py-2 px-3 text-center text-[var(--text-primary)]">STRIKE</th>
                <th
                  colSpan={6}
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--status-bearish)' }}
                  className="py-2 px-3 text-center border-l"
                >
                  PUTS (Click Bid=Sell / Ask=Buy)
                </th>
              </tr>
              <tr
                style={{ backgroundColor: 'var(--bg-recessed)', borderColor: 'var(--border-hairline)' }}
                className="border-b text-[11px] text-[var(--text-secondary)]"
              >
                <th className="py-2 px-2">OI</th>
                <th className="py-2 px-2">IV</th>
                <th className="py-2 px-2">Delta</th>
                <th className="py-2 px-2">Theta</th>
                <th className="py-2 px-2">Bid</th>
                <th style={{ borderColor: 'var(--border-hairline)' }} className="py-2 px-2 border-r">
                  Ask
                </th>
                <th className="py-2 px-3 text-center">Price</th>
                <th style={{ borderColor: 'var(--border-hairline)' }} className="py-2 px-2 border-l">
                  Bid
                </th>
                <th className="py-2 px-2">Ask</th>
                <th className="py-2 px-2">Theta</th>
                <th className="py-2 px-2">Delta</th>
                <th className="py-2 px-2">IV</th>
                <th className="py-2 px-2">OI</th>
              </tr>
            </thead>
            <tbody className="vesper-divide-y text-xs font-mono tabular-nums">
              {rows.map(({ strike, call, put }) => {
                const isNearSpot = Math.abs(strike - quote.price) <= (rows[1]?.strike - rows[0]?.strike || 5) * 0.55;
                const itmBg = 'var(--bg-recessed)';
                return (
                  <tr
                    key={strike}
                    style={isNearSpot ? { backgroundColor: 'var(--bg-active-row)' } : undefined}
                    className="vesper-row-hover transition-colors"
                  >
                    {/* CALL SIDE */}
                    <td style={call.inTheMoney ? { backgroundColor: itmBg } : undefined} className="py-2 px-2">
                      <div className="flex items-center justify-end gap-1.5">
                        <span className="text-[var(--text-secondary)]">{call.openInterest.toLocaleString()}</span>
                        <span
                          style={{
                            width: `${Math.max(4, (call.openInterest / maxOi) * 28)}px`,
                            backgroundColor: 'var(--status-bullish)',
                            opacity: 0.45,
                          }}
                          className="h-1.5 rounded-sm"
                        />
                      </div>
                    </td>
                    <td style={call.inTheMoney ? { backgroundColor: itmBg } : undefined} className="py-2 px-2 text-[var(--text-primary)]">
                      {(call.iv * 100).toFixed(1)}%
                    </td>
                    <td style={call.inTheMoney ? { backgroundColor: itmBg } : undefined} className="py-2 px-2 text-[var(--text-primary)]">
                      {call.delta.toFixed(2)}
                    </td>
                    <td style={call.inTheMoney ? { backgroundColor: itmBg } : undefined} className="py-2 px-2 text-[var(--text-secondary)]">
                      {call.theta.toFixed(2)}
                    </td>
                    <td style={call.inTheMoney ? { backgroundColor: itmBg } : undefined} className="py-2 px-1.5">
                      <button
                        type="button"
                        title="Sell Call at Bid"
                        onClick={() => triggerAdd(call, 'sell')}
                        className="px-1.5 py-0.5 rounded text-[var(--text-primary)] hover:text-[var(--status-bearish)] transition-colors"
                      >
                        {call.bid.toFixed(2)}
                      </button>
                    </td>
                    <td
                      style={{
                        borderColor: 'var(--border-hairline)',
                        ...(call.inTheMoney ? { backgroundColor: itmBg } : {}),
                      }}
                      className="py-2 px-1.5 border-r"
                    >
                      <button
                        type="button"
                        title="Buy Call at Ask"
                        onClick={() => triggerAdd(call, 'buy')}
                        className="px-1.5 py-0.5 rounded text-[var(--text-primary)] hover:text-[var(--status-bullish)] transition-colors"
                      >
                        {call.ask.toFixed(2)}
                      </button>
                    </td>

                    {/* STRIKE */}
                    <td
                      style={{ backgroundColor: 'var(--bg-recessed)' }}
                      className="py-2 px-3 text-center font-semibold text-[var(--text-primary)]"
                    >
                      ${strike.toFixed(2)}
                    </td>

                    {/* PUT SIDE */}
                    {put && (
                      <>
                        <td
                          style={{
                            borderColor: 'var(--border-hairline)',
                            ...(put.inTheMoney ? { backgroundColor: itmBg } : {}),
                          }}
                          className="py-2 px-1.5 border-l"
                        >
                          <button
                            type="button"
                            title="Sell Put at Bid"
                            onClick={() => triggerAdd(put, 'sell')}
                            className="px-1.5 py-0.5 rounded text-[var(--text-primary)] hover:text-[var(--status-bearish)] transition-colors"
                          >
                            {put.bid.toFixed(2)}
                          </button>
                        </td>
                        <td style={put.inTheMoney ? { backgroundColor: itmBg } : undefined} className="py-2 px-1.5">
                          <button
                            type="button"
                            title="Buy Put at Ask"
                            onClick={() => triggerAdd(put, 'buy')}
                            className="px-1.5 py-0.5 rounded text-[var(--text-primary)] hover:text-[var(--status-bullish)] transition-colors"
                          >
                            {put.ask.toFixed(2)}
                          </button>
                        </td>
                        <td style={put.inTheMoney ? { backgroundColor: itmBg } : undefined} className="py-2 px-2 text-[var(--text-secondary)]">
                          {put.theta.toFixed(2)}
                        </td>
                        <td style={put.inTheMoney ? { backgroundColor: itmBg } : undefined} className="py-2 px-2 text-[var(--text-primary)]">
                          {put.delta.toFixed(2)}
                        </td>
                        <td style={put.inTheMoney ? { backgroundColor: itmBg } : undefined} className="py-2 px-2 text-[var(--text-primary)]">
                          {(put.iv * 100).toFixed(1)}%
                        </td>
                        <td style={put.inTheMoney ? { backgroundColor: itmBg } : undefined} className="py-2 px-2">
                          <div className="flex items-center justify-end gap-1.5">
                            <span
                              style={{
                                width: `${Math.max(4, (put.openInterest / maxOi) * 28)}px`,
                                backgroundColor: 'var(--status-bearish)',
                                opacity: 0.45,
                              }}
                              className="h-1.5 rounded-sm"
                            />
                            <span className="text-[var(--text-secondary)]">{put.openInterest.toLocaleString()}</span>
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
