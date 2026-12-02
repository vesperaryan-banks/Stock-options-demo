import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, ArrowUpRight, Copy, Check } from 'lucide-react';
import type { ScannerRow, StrategyPresetId } from '../types/market.ts';

interface SignalScannerProps {
  onLoadSetup: (symbol: string, strategyId: StrategyPresetId) => void;
}

export const SignalScanner: React.FC<SignalScannerProps> = ({ onLoadSetup }) => {
  const [rows, setRows] = useState<ScannerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [ivFilter, setIvFilter] = useState<'all' | 'high' | 'low'>('all');
  const [biasFilter, setBiasFilter] = useState<'all' | 'Bullish' | 'Bearish' | 'Range-Bound'>('all');
  const [verifiedOnly, setVerifiedOnly] = useState<boolean>(false);
  const [maxBudget, setMaxBudget] = useState<string>('all');
  const [minRr, setMinRr] = useState<number>(0);
  const [copiedSymbol, setCopiedSymbol] = useState<string | null>(null);

  const handleCopyTicket = async (row: ScannerRow) => {
    await navigator.clipboard.writeText(row.copyTicketText);
    setCopiedSymbol(row.symbol);
    setTimeout(() => setCopiedSymbol((prev) => (prev === row.symbol ? null : prev)), 1800);
  };

  const fetchScanner = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/market/scanner');
      if (!res.ok) throw new Error('Failed to load scanner data.');
      const data = (await res.json()) as { rows: ScannerRow[] };
      setRows(data.rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to scan market universe.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchScanner();
  }, []);

  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      if (
        search &&
        !r.symbol.toLowerCase().includes(search.toLowerCase()) &&
        !r.name.toLowerCase().includes(search.toLowerCase())
      ) {
        return false;
      }
      if (ivFilter === 'high' && r.ivRank < 40) return false;
      if (ivFilter === 'low' && r.ivRank >= 40) return false;
      if (biasFilter !== 'all' && r.trendBias !== biasFilter) return false;
      if (verifiedOnly && r.auditVerdict !== 'HIGH-PROBABILITY CONFIRMED') return false;
      if (maxBudget !== 'all' && r.minInvestment > Number(maxBudget)) return false;
      if (minRr > 0 && r.rewardRiskNumeric < minRr) return false;
      return true;
    });
  }, [rows, search, ivFilter, biasFilter, verifiedOnly, maxBudget, minRr]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            01. High-Probability Setup &amp; Volatility Edge Scanner
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Filter liquid optionable equities by minimum capital outlay, potential reward-to-risk ratio, and IV regime
          </p>
        </div>

        <button
          type="button"
          onClick={fetchScanner}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg vesper-btn-outline whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Scan
        </button>
      </div>

      {/* Filter Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 vesper-card rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter ticker or company..."
            className="w-48 vesper-input rounded-lg px-3 py-1.5 text-xs placeholder:text-[var(--text-muted)]"
          />

          <div className="flex items-center gap-1 p-1 vesper-recessed rounded-lg">
            {([
              ['all', 'All IV'],
              ['high', 'IVR ≥40'],
              ['low', 'IVR <40'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setIvFilter(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  ivFilter === key
                    ? 'vesper-btn-gold font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 vesper-recessed rounded-lg">
            {(['all', 'Bullish', 'Bearish', 'Range-Bound'] as const).map((bias) => (
              <button
                key={bias}
                type="button"
                onClick={() => setBiasFilter(bias)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  biasFilter === bias
                    ? 'vesper-btn-gold font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {bias === 'all' ? 'All Biases' : bias}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Filter by maximum investment"
              value={maxBudget}
              onChange={(e) => setMaxBudget(e.target.value)}
              className="vesper-input rounded-lg px-2.5 py-1.5 text-xs font-mono"
            >
              <option value="all">Max Capital: Any</option>
              <option value="300">Max Capital: ≤ $300</option>
              <option value="500">Max Capital: ≤ $500</option>
              <option value="1000">Max Capital: ≤ $1,000</option>
            </select>

            <select
              aria-label="Filter by minimum reward to risk ratio"
              value={minRr}
              onChange={(e) => setMinRr(Number(e.target.value))}
              className="vesper-input rounded-lg px-2.5 py-1.5 text-xs font-mono"
            >
              <option value={0}>Min R:R: Any</option>
              <option value={0.4}>Min R:R: ≥ 0.40x</option>
              <option value={0.75}>Min R:R: ≥ 0.75x</option>
              <option value={1}>Min R:R: ≥ 1.00x</option>
              <option value={1.5}>Min R:R: ≥ 1.50x</option>
            </select>

            <button
              type="button"
              onClick={() => setVerifiedOnly((v) => !v)}
              style={
                verifiedOnly
                  ? {
                      backgroundColor: 'var(--status-bullish-soft)',
                      color: 'var(--status-bullish)',
                      borderColor: 'var(--status-bullish)',
                    }
                  : undefined
              }
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                verifiedOnly ? '' : 'vesper-btn-outline'
              }`}
            >
              {verifiedOnly ? 'Confirmed High-Prob Only' : 'All Audit States'}
            </button>
          </div>
        </div>

        <div className="text-xs font-mono text-[var(--text-secondary)] tabular-nums">
          {filteredRows.length} of {rows.length} setups
        </div>
      </div>

      {error && (
        <div
          style={{
            backgroundColor: 'var(--status-bearish-soft)',
            borderColor: 'var(--status-bearish)',
            color: 'var(--status-bearish)',
          }}
          className="p-4 border rounded-xl text-xs"
        >
          {error}
        </div>
      )}

      {/* High-Density Scanner Table */}
      <div className="vesper-card rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr
                style={{ backgroundColor: 'var(--bg-recessed)', borderColor: 'var(--border-hairline)' }}
                className="border-b text-[11px] font-medium text-[var(--text-secondary)]"
              >
                <th className="py-3 px-4">Ticker</th>
                <th className="py-3 px-3 text-right">Spot</th>
                <th className="py-3 px-3 text-right">IV30 / HV20</th>
                <th className="py-3 px-3 text-right">IV Rank</th>
                <th className="py-3 px-3">Bias</th>
                <th className="py-3 px-3">Suggested Strategy</th>
                <th className="py-3 px-3 text-right">Min Capital</th>
                <th className="py-3 px-3 text-right">Reward / Risk</th>
                <th className="py-3 px-3">Entry Zone</th>
                <th className="py-3 px-3">Stop / Target Exit</th>
                <th className="py-3 px-3 text-right">PoP</th>
                <th className="py-3 px-3">Prob. Audit</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="vesper-divide-y text-xs">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={13} className="py-3.5 px-4">
                      <div className="h-4 bg-[var(--bg-recessed)] rounded animate-pulse w-full" />
                    </td>
                  </tr>
                ))
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-10 text-center text-[var(--text-secondary)]">
                    No setups match the active capital, risk/reward, or volatility filters.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr key={row.symbol} className="vesper-row-hover transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-mono font-semibold text-[var(--text-primary)]">
                        {row.symbol}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate max-w-[130px]">
                        {row.name}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      <div className="text-[var(--text-primary)] font-medium">
                        ${row.price.toFixed(2)}
                      </div>
                      <div
                        style={{
                          color:
                            row.changePercent >= 0
                              ? 'var(--status-bullish)'
                              : 'var(--status-bearish)',
                        }}
                        className="text-[11px]"
                      >
                        {row.changePercent >= 0 ? '+' : ''}
                        {row.changePercent.toFixed(2)}%
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      <div className="text-[var(--text-primary)]">
                        {row.iv30}% / {row.hv20}%
                      </div>
                      <div
                        style={{
                          color:
                            row.ivHvSpread >= 0
                              ? 'var(--status-bullish)'
                              : 'var(--status-volatile)',
                        }}
                        className="text-[11px]"
                      >
                        {row.ivHvSpread >= 0 ? `+${row.ivHvSpread}% VRP` : `${row.ivHvSpread}% Disc`}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      <span
                        style={{
                          color:
                            row.ivRank >= 50
                              ? 'var(--status-volatile)'
                              : row.ivRank < 25
                                ? 'var(--accent-info)'
                                : 'var(--text-primary)',
                        }}
                        className="font-semibold"
                      >
                        {row.ivRank}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        style={{
                          color:
                            row.trendBias === 'Bullish'
                              ? 'var(--status-bullish)'
                              : row.trendBias === 'Bearish'
                                ? 'var(--status-bearish)'
                                : 'var(--status-neutral)',
                        }}
                        className="text-xs font-semibold"
                      >
                        {row.trendBias}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-[var(--text-primary)]">
                        {row.suggestedStrategyName}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {row.signalLabel}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                      ${row.minInvestment.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      <span
                        style={{
                          color:
                            row.rewardRiskNumeric >= 1
                              ? 'var(--status-bullish)'
                              : 'var(--text-primary)',
                        }}
                        className={row.rewardRiskNumeric >= 1 ? 'font-semibold' : ''}
                      >
                        {row.riskReward}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-[var(--text-secondary)]">
                      {row.entryZone}
                    </td>
                    <td className="py-3 px-3 text-[11px] font-mono">
                      <div style={{ color: 'var(--status-bearish)' }}>Stop: {row.stopExit}</div>
                      <div style={{ color: 'var(--status-bullish)' }}>Target: {row.targetExit}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                      {row.pop}%
                    </td>
                    <td className="py-3 px-3 text-[11px] font-mono tabular-nums">
                      <span
                        style={{
                          color:
                            row.auditVerdict === 'HIGH-PROBABILITY CONFIRMED'
                              ? 'var(--status-bullish)'
                              : row.auditVerdict === 'CONDITIONAL — REVIEW CAUTIONS'
                                ? 'var(--status-volatile)'
                                : 'var(--status-bearish)',
                        }}
                        className="font-semibold"
                      >
                        {row.auditScore}{' '}
                        {row.auditVerdict === 'HIGH-PROBABILITY CONFIRMED'
                          ? 'CONFIRMED'
                          : row.auditVerdict === 'CONDITIONAL — REVIEW CAUTIONS'
                            ? 'CAUTION'
                            : 'FAIL'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopyTicket(row)}
                          title="Copy verified trade ticket"
                          className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-lg vesper-btn-outline whitespace-nowrap shrink-0"
                        >
                          {copiedSymbol === row.symbol ? (
                            <Check style={{ color: 'var(--status-bullish)' }} className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedSymbol === row.symbol ? 'Copied' : 'Copy'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onLoadSetup(row.symbol, row.suggestedStrategyId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg vesper-btn-inspect whitespace-nowrap shrink-0"
                        >
                          Inspect
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
