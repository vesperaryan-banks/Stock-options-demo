import React, { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { buildPriceTimeHeatmap } from '../lib/optionsMath.ts';
import type { StockQuote, StrategyEvaluation, StrategyLeg } from '../types/market.ts';

interface PayoffDiagramProps {
  evaluation: StrategyEvaluation;
  legs: StrategyLeg[];
  quote: StockQuote;
  daysElapsed: number;
  maxDte: number;
  ivShiftPct: number;
  onDaysElapsedChange: (days: number) => void;
  onIvShiftChange: (pct: number) => void;
}

export const PayoffDiagram: React.FC<PayoffDiagramProps> = ({
  evaluation,
  legs,
  quote,
  daysElapsed,
  maxDte,
  ivShiftPct,
  onDaysElapsedChange,
  onIvShiftChange,
}) => {
  const [viewMode, setViewMode] = useState<'curve' | 'heatmap'>('curve');
  const [heatmapUnit, setHeatmapUnit] = useState<'dollars' | 'roi'>('dollars');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const heatmap = useMemo(
    () => buildPriceTimeHeatmap(legs, quote, ivShiftPct),
    [legs, quote, ivShiftPct]
  );

  const width = 760;
  const height = 350;
  const pad = { top: 34, right: 24, bottom: 42, left: 68 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const {
    minPrice,
    maxPrice,
    minPnl,
    maxPnl,
    zeroY,
    expPath,
    expProfitSegments,
    expLossSegments,
    tZeroPath,
    tMidPath,
    densityPath,
    xScale,
    yScale,
  } = useMemo(() => {
    const pts = evaluation.curvePoints;
    if (pts.length < 2) {
      return {
        minPrice: quote.price * 0.85,
        maxPrice: quote.price * 1.15,
        minPnl: -500,
        maxPnl: 500,
        zeroY: pad.top + plotH / 2,
        expPath: '',
        expProfitSegments: [] as string[],
        expLossSegments: [] as string[],
        tZeroPath: '',
        tMidPath: '',
        densityPath: '',
        xScale: () => pad.left,
        yScale: () => pad.top,
      };
    }

    const loP = pts[0].price;
    const hiP = pts[pts.length - 1].price;
    const allPnls = pts.flatMap((p) => [p.expPnl, p.tZeroPnl, p.tMidPnl, 0]);
    const rawMin = Math.min(...allPnls);
    const rawMax = Math.max(...allPnls);
    const span = Math.max(100, rawMax - rawMin);
    const minY = rawMin - span * 0.14;
    const maxY = rawMax + span * 0.14;

    const xs = (p: number) => pad.left + ((p - loP) / Math.max(0.01, hiP - loP)) * plotW;
    const ys = (v: number) => pad.top + plotH - ((v - minY) / Math.max(1, maxY - minY)) * plotH;
    const zy = ys(0);

    const buildLine = (accessor: (pt: (typeof pts)[number]) => number) =>
      pts
        .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xs(pt.price).toFixed(1)} ${ys(accessor(pt)).toFixed(1)}`)
        .join(' ');

    const profitAreas: string[] = [];
    const lossAreas: string[] = [];

    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const x1 = xs(a.price);
      const x2 = xs(b.price);
      const y1 = ys(a.expPnl);
      const y2 = ys(b.expPnl);

      if (a.expPnl >= 0 && b.expPnl >= 0) {
        profitAreas.push(`M ${x1.toFixed(1)} ${zy.toFixed(1)} L ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} L ${x2.toFixed(1)} ${zy.toFixed(1)} Z`);
      } else if (a.expPnl <= 0 && b.expPnl <= 0) {
        lossAreas.push(`M ${x1.toFixed(1)} ${zy.toFixed(1)} L ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} L ${x2.toFixed(1)} ${zy.toFixed(1)} Z`);
      } else {
        const frac = Math.abs(a.expPnl) / (Math.abs(a.expPnl) + Math.abs(b.expPnl));
        const zx = x1 + frac * (x2 - x1);
        if (a.expPnl >= 0) {
          profitAreas.push(`M ${x1.toFixed(1)} ${zy.toFixed(1)} L ${x1.toFixed(1)} ${y1.toFixed(1)} L ${zx.toFixed(1)} ${zy.toFixed(1)} Z`);
          lossAreas.push(`M ${zx.toFixed(1)} ${zy.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} L ${x2.toFixed(1)} ${zy.toFixed(1)} Z`);
        } else {
          lossAreas.push(`M ${x1.toFixed(1)} ${zy.toFixed(1)} L ${x1.toFixed(1)} ${y1.toFixed(1)} L ${zx.toFixed(1)} ${zy.toFixed(1)} Z`);
          profitAreas.push(`M ${zx.toFixed(1)} ${zy.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} L ${x2.toFixed(1)} ${zy.toFixed(1)} Z`);
        }
      }
    }

    const maxDens = Math.max(...pts.map((p) => p.density), 1e-6);
    const densPts = pts.map((pt) => {
      const px = xs(pt.price);
      const py = pad.top + plotH - (pt.density / maxDens) * (plotH * 0.34);
      return `${px.toFixed(1)} ${py.toFixed(1)}`;
    });
    const dPath = `M ${xs(loP).toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${densPts.join(' L ')} L ${xs(hiP).toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;

    return {
      minPrice: loP,
      maxPrice: hiP,
      minPnl: minY,
      maxPnl: maxY,
      zeroY: zy,
      expPath: buildLine((p) => p.expPnl),
      expProfitSegments: profitAreas,
      expLossSegments: lossAreas,
      tZeroPath: buildLine((p) => p.tZeroPnl),
      tMidPath: buildLine((p) => p.tMidPnl),
      densityPath: dPath,
      xScale: xs,
      yScale: ys,
    };
  }, [evaluation.curvePoints, quote.price, plotW, plotH]);

  const spotX = xScale(quote.price);
  const emLowX = xScale(Math.max(minPrice, quote.price - quote.expectedMove1SD));
  const emHighX = xScale(Math.min(maxPrice, quote.price + quote.expectedMove1SD));

  const yTicks = useMemo(() => {
    const ticks: number[] = [];
    const count = 4;
    for (let i = 0; i <= count; i++) {
      ticks.push(minPnl + ((maxPnl - minPnl) * i) / count);
    }
    return ticks;
  }, [minPnl, maxPnl]);

  const xTicks = useMemo(() => {
    const ticks: number[] = [];
    const count = 5;
    for (let i = 0; i <= count; i++) {
      ticks.push(minPrice + ((maxPrice - minPrice) * i) / count);
    }
    return ticks;
  }, [minPrice, maxPrice]);

  const hovered = hoverIdx !== null ? evaluation.curvePoints[hoverIdx] : null;

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clampedX = Math.max(pad.left, Math.min(width - pad.right, relX));
    const targetPrice =
      minPrice + ((clampedX - pad.left) / plotW) * (maxPrice - minPrice);

    let bestIdx = 0;
    let bestDist = Infinity;
    evaluation.curvePoints.forEach((pt, idx) => {
      const d = Math.abs(pt.price - targetPrice);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    setHoverIdx(bestIdx);
  };

  const formatDollar = (v: number) => {
    const sign = v > 0 ? '+' : v < 0 ? '-' : '';
    return `${sign}$${Math.abs(v).toLocaleString(undefined, {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })}`;
  };

  const cellColorStyle = (pnl: number): React.CSSProperties => {
    if (pnl > 0) {
      const intensity = Math.min(0.65, 0.12 + (pnl / Math.max(50, heatmap.maxProfitCell)) * 0.53);
      return { backgroundColor: `rgba(16, 185, 129, ${intensity.toFixed(2)})` };
    }
    if (pnl < 0) {
      const intensity = Math.min(0.65, 0.12 + (Math.abs(pnl) / Math.max(50, Math.abs(heatmap.maxLossCell))) * 0.53);
      return { backgroundColor: `rgba(244, 63, 94, ${intensity.toFixed(2)})` };
    }
    return { backgroundColor: 'rgba(30, 41, 59, 0.45)' };
  };

  return (
    <div className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
      {/* Chart Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-800/80">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            02. Visual Payoff &amp; Price × Time Loss Topology
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Switch between continuous payoff curves and day-by-day price/time decay matrix
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {viewMode === 'heatmap' && (
            <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setHeatmapUnit('dollars')}
                className={`px-2 py-0.5 text-[11px] font-mono rounded transition-colors ${
                  heatmapUnit === 'dollars'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                $ P&amp;L
              </button>
              <button
                type="button"
                onClick={() => setHeatmapUnit('roi')}
                className={`px-2 py-0.5 text-[11px] font-mono rounded transition-colors ${
                  heatmapUnit === 'roi'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                % ROI
              </button>
            </div>
          )}

          <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('curve')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'curve'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Payoff Curves
            </button>
            <button
              type="button"
              onClick={() => setViewMode('heatmap')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'heatmap'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Price × Time Heatmap
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'curve' ? (
        <>
          {/* Live Hover Readout Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-2 bg-slate-900/60 border-b border-slate-800/70 text-xs font-mono tabular-nums">
            {hovered ? (
              <>
                <div className="flex flex-wrap items-center gap-4">
                  <span className="text-slate-400">
                    Spot:{' '}
                    <strong className="text-slate-100">${hovered.price.toFixed(2)}</strong>{' '}
                    <span className="text-slate-500">
                      ({hovered.price >= quote.price ? '+' : ''}
                      {(((hovered.price - quote.price) / quote.price) * 100).toFixed(1)}%)
                    </span>
                  </span>
                  <span className="text-slate-400">
                    At Exp:{' '}
                    <strong
                      className={
                        hovered.expPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }
                    >
                      {formatDollar(hovered.expPnl)}
                    </strong>
                  </span>
                  <span className="text-slate-400">
                    At T+{daysElapsed}:{' '}
                    <strong
                      className={
                        hovered.tZeroPnl >= 0 ? 'text-sky-400' : 'text-amber-400'
                      }
                    >
                      {formatDollar(hovered.tZeroPnl)}
                    </strong>
                  </span>
                </div>
                <span className="text-slate-500">Crosshair active</span>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-4 text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-emerald-400 inline-block" />
                    Profit Exp
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-rose-400 inline-block" />
                    Loss Exp
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 border-t-2 border-dashed border-sky-400 inline-block" />
                    T+{daysElapsed}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 border-t border-dotted border-amber-400 inline-block" />
                    T+{Math.round(maxDte / 2)}
                  </span>
                </div>
                <span className="text-slate-500">Hover chart to inspect price slices</span>
              </>
            )}
          </div>

          {/* Main Interactive SVG Canvas */}
          <div className="p-3 sm:p-4">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-auto select-none cursor-crosshair"
              onMouseMove={handleMouseMove}
              onMouseLeave={() => setHoverIdx(null)}
              role="img"
              aria-label="Options strategy payoff diagram with profit and loss zones"
            >
              <rect
                x={emLowX}
                y={pad.top}
                width={Math.max(2, emHighX - emLowX)}
                height={plotH}
                fill="rgba(59, 130, 246, 0.05)"
              />
              <line
                x1={emLowX}
                y1={pad.top}
                x2={emLowX}
                y2={pad.top + plotH}
                stroke="rgba(59, 130, 246, 0.25)"
                strokeDasharray="2 4"
              />
              <line
                x1={emHighX}
                y1={pad.top}
                x2={emHighX}
                y2={pad.top + plotH}
                stroke="rgba(59, 130, 246, 0.25)"
                strokeDasharray="2 4"
              />
              <text
                x={(emLowX + emHighX) / 2}
                y={pad.top - 10}
                textAnchor="middle"
                className="fill-blue-400/80 text-[10px] font-mono"
              >
                ±1σ Expected Move (68% prob)
              </text>

              {yTicks.map((val, idx) => {
                const y = yScale(val);
                return (
                  <g key={idx}>
                    <line
                      x1={pad.left}
                      y1={y}
                      x2={width - pad.right}
                      y2={y}
                      stroke="rgba(148, 163, 184, 0.1)"
                      strokeWidth={1}
                    />
                    <text
                      x={pad.left - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px] font-mono"
                    >
                      {formatDollar(val)}
                    </text>
                  </g>
                );
              })}

              {xTicks.map((p, idx) => {
                const x = xScale(p);
                return (
                  <g key={idx}>
                    <line
                      x1={x}
                      y1={pad.top}
                      x2={x}
                      y2={pad.top + plotH}
                      stroke="rgba(148, 163, 184, 0.07)"
                      strokeWidth={1}
                    />
                    <text
                      x={x}
                      y={height - 14}
                      textAnchor="middle"
                      className="fill-slate-400 text-[10px] font-mono"
                    >
                      ${p.toFixed(0)}
                    </text>
                  </g>
                );
              })}

              {densityPath && (
                <path d={densityPath} fill="rgba(148, 163, 184, 0.12)" stroke="none" />
              )}

              {expProfitSegments.map((d, i) => (
                <path key={`p-${i}`} d={d} fill="rgba(16, 185, 129, 0.16)" />
              ))}
              {expLossSegments.map((d, i) => (
                <path key={`l-${i}`} d={d} fill="rgba(244, 63, 94, 0.17)" />
              ))}

              {evaluation.lossZones.map((lz, idx) => {
                const x1 = xScale(lz.fromPrice);
                const x2 = xScale(lz.toPrice);
                const span = x2 - x1;
                if (span < 42) return null;
                return (
                  <g key={`lz-${idx}`}>
                    <text
                      x={x1 + span / 2}
                      y={pad.top + plotH - 12}
                      textAnchor="middle"
                      className="fill-rose-300/90 text-[10px] font-medium"
                    >
                      {lz.label}
                    </text>
                  </g>
                );
              })}

              <line
                x1={pad.left}
                y1={zeroY}
                x2={width - pad.right}
                y2={zeroY}
                stroke="rgba(226, 232, 240, 0.45)"
                strokeWidth={1.2}
              />

              <path
                d={tMidPath}
                fill="none"
                stroke="#FBBF24"
                strokeWidth={1.5}
                strokeDasharray="2 3"
                opacity={0.75}
              />

              <path
                d={tZeroPath}
                fill="none"
                stroke="#38BDF8"
                strokeWidth={2}
                strokeDasharray="5 4"
              />

              <defs>
                <clipPath id="profit-clip">
                  <rect x={pad.left} y={pad.top} width={plotW} height={Math.max(0, zeroY - pad.top)} />
                </clipPath>
                <clipPath id="loss-clip">
                  <rect
                    x={pad.left}
                    y={zeroY}
                    width={plotW}
                    height={Math.max(0, pad.top + plotH - zeroY)}
                  />
                </clipPath>
              </defs>
              <path
                d={expPath}
                fill="none"
                stroke="#10B981"
                strokeWidth={2.5}
                clipPath="url(#profit-clip)"
              />
              <path
                d={expPath}
                fill="none"
                stroke="#F43F5E"
                strokeWidth={2.5}
                clipPath="url(#loss-clip)"
              />

              <line
                x1={spotX}
                y1={pad.top}
                x2={spotX}
                y2={pad.top + plotH}
                stroke="#E2E8F0"
                strokeWidth={1}
                strokeDasharray="3 3"
                opacity={0.7}
              />
              <text
                x={spotX}
                y={pad.top + 14}
                textAnchor="middle"
                className="fill-slate-200 text-[10px] font-mono font-semibold"
              >
                Spot ${quote.price.toFixed(2)}
              </text>

              {evaluation.breakevens.map((be, idx) => {
                const bx = xScale(be);
                return (
                  <g key={`be-${idx}`}>
                    <circle
                      cx={bx}
                      cy={zeroY}
                      r={4.5}
                      fill="#0B1120"
                      stroke="#F59E0B"
                      strokeWidth={2}
                    />
                    <text
                      x={bx}
                      y={zeroY - 10}
                      textAnchor="middle"
                      className="fill-amber-300 text-[10px] font-mono font-medium"
                    >
                      BE ${be.toFixed(2)}
                    </text>
                  </g>
                );
              })}

              {hovered && (
                <g>
                  <line
                    x1={xScale(hovered.price)}
                    y1={pad.top}
                    x2={xScale(hovered.price)}
                    y2={pad.top + plotH}
                    stroke="#94A3B8"
                    strokeWidth={1}
                    strokeDasharray="2 2"
                  />
                  <circle
                    cx={xScale(hovered.price)}
                    cy={yScale(hovered.expPnl)}
                    r={4.5}
                    fill={hovered.expPnl >= 0 ? '#10B981' : '#F43F5E'}
                    stroke="#0B1120"
                    strokeWidth={1.5}
                  />
                  <circle
                    cx={xScale(hovered.price)}
                    cy={yScale(hovered.tZeroPnl)}
                    r={4}
                    fill="#38BDF8"
                    stroke="#0B1120"
                    strokeWidth={1.5}
                  />
                </g>
              )}
            </svg>
          </div>
        </>
      ) : (
        /* Price × Time Heatmap Matrix */
        <div className="p-4 overflow-x-auto">
          <table className="w-full text-right border-collapse font-mono tabular-nums text-[11px]">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 px-3 text-left">Spot Level</th>
                {heatmap.dayLabels.map((lbl, cIdx) => (
                  <th key={cIdx} className="py-2 px-2 text-center font-medium">
                    {lbl}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-900">
              {heatmap.priceLevels.map((price, rIdx) => {
                const isSpotRow = Math.abs(price - quote.price) < 0.02;
                const pctDiff = (((price - quote.price) / quote.price) * 100).toFixed(0);
                return (
                  <tr key={rIdx} className={isSpotRow ? 'ring-1 ring-blue-400/70' : ''}>
                    <td
                      className={`py-1.5 px-3 text-left whitespace-nowrap ${
                        isSpotRow ? 'text-blue-300 font-semibold bg-blue-950/30' : 'text-slate-300'
                      }`}
                    >
                      ${price.toFixed(2)}{' '}
                      <span className="text-[10px] text-slate-500">
                        ({Number(pctDiff) > 0 ? `+${pctDiff}%` : isSpotRow ? 'Spot' : `${pctDiff}%`})
                      </span>
                    </td>
                    {heatmap.cells[rIdx].map((pnl, cIdx) => {
                      const roi =
                        evaluation.minInvestment > 0
                          ? Math.round((pnl / evaluation.minInvestment) * 100)
                          : 0;
                      return (
                        <td
                          key={cIdx}
                          style={cellColorStyle(pnl)}
                          className={`py-1.5 px-2 text-center border border-[#0B1120]/60 ${
                            pnl > 0 ? 'text-emerald-100' : pnl < 0 ? 'text-rose-100' : 'text-slate-300'
                          }`}
                        >
                          {heatmapUnit === 'dollars'
                            ? formatDollar(pnl)
                            : `${roi > 0 ? '+' : ''}${roi}%`}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* What-If Time & Implied Volatility Stress Sliders */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 px-5 py-3.5 bg-slate-900/50 border-t border-slate-800/80 items-center">
        <div className="md:col-span-5">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-slate-300 font-medium">Time Progression (Theta Decay)</span>
            <span className="font-mono tabular-nums text-sky-400">
              Day {daysElapsed} of {maxDte} ({Math.max(0, maxDte - daysElapsed)} DTE left)
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(1, maxDte)}
            value={daysElapsed}
            onChange={(e) => onDaysElapsedChange(Number(e.target.value))}
            className="w-full accent-sky-500 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
          />
        </div>

        <div className="md:col-span-5">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-slate-300 font-medium">Implied Volatility Shock</span>
            <span
              className={`font-mono tabular-nums ${
                ivShiftPct > 0
                  ? 'text-amber-400'
                  : ivShiftPct < 0
                    ? 'text-emerald-400'
                    : 'text-slate-300'
              }`}
            >
              {ivShiftPct > 0 ? `+${ivShiftPct}% IV Spike` : ivShiftPct < 0 ? `${ivShiftPct}% IV Crush` : '0% (Current IV)'}
            </span>
          </div>
          <input
            type="range"
            min={-50}
            max={50}
            step={5}
            value={ivShiftPct}
            onChange={(e) => onIvShiftChange(Number(e.target.value))}
            className="w-full accent-blue-500 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
          />
        </div>

        <div className="md:col-span-2 flex justify-end">
          <button
            type="button"
            onClick={() => {
              onDaysElapsedChange(0);
              onIvShiftChange(0);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Stress
          </button>
        </div>
      </div>
    </div>
  );
};
