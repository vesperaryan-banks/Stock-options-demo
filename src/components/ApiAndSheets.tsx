import React, { useState } from 'react';
import { Play, Copy, Check } from 'lucide-react';
import type { StockQuote } from '../types/market.ts';

interface ApiAndSheetsProps {
  quote: StockQuote;
}

export const ApiAndSheets: React.FC<ApiAndSheetsProps> = ({ quote }) => {
  const [endpoint, setEndpoint] = useState<'quote' | 'chain' | 'candles' | 'scanner'>('chain');
  const [format, setFormat] = useState<'json' | 'csv'>('json');
  const [responseBody, setResponseBody] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [copiedFormula, setCopiedFormula] = useState<string | null>(null);

  const buildUrl = () => {
    if (endpoint === 'scanner') return `/api/market/scanner`;
    const base = `/api/market/${endpoint}/${quote.symbol}`;
    return format === 'csv' ? `${base}?format=csv` : base;
  };

  const handleRunQuery = async () => {
    setLoading(true);
    try {
      const res = await fetch(buildUrl());
      const text = await res.text();
      if (format === 'json' || endpoint === 'scanner') {
        try {
          const parsed = JSON.parse(text);
          setResponseBody(JSON.stringify(parsed, null, 2).slice(0, 6000));
        } catch {
          setResponseBody(text.slice(0, 6000));
        }
      } else {
        setResponseBody(text.slice(0, 6000));
      }
    } catch (err) {
      setResponseBody(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  const sheetsFormulas = [
    {
      label: 'Real-Time Stock Quote & Volatility Metrics',
      formula: `=IMPORTDATA("${window.location.origin}/api/market/quote/${quote.symbol}?format=csv")`,
      desc: 'Streams Spot, IV30, HV20, IV Rank, RSI(14), Expected Move, and Put/Call ratio directly into Google Sheets.',
    },
    {
      label: 'Full 30-DTE Options Chain with Greeks',
      formula: `=IMPORTDATA("${window.location.origin}/api/market/chain/${quote.symbol}?dte=30&format=csv")`,
      desc: 'Imports OCC symbols, strikes, bid/ask/mid, volume, open interest, IV, Delta, Gamma, Theta, and Vega.',
    },
    {
      label: '1-Year Daily OHLCV Candles',
      formula: `=IMPORTDATA("${window.location.origin}/api/market/candles/${quote.symbol}?format=csv")`,
      desc: 'Populates historical daily bars for custom backtests and technical calculations.',
    },
  ];

  const copyText = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedFormula(id);
    setTimeout(() => setCopiedFormula(null), 1600);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-100">
          01. REST API Sandbox &amp; Google Sheets Integration
        </h2>
        <p className="text-xs text-slate-400">
          Full programmatic JSON and CSV endpoints plus zero-credit-wall Google Sheets formulas
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Live Endpoint Sandbox */}
        <div className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
                {(['quote', 'chain', 'candles', 'scanner'] as const).map((ep) => (
                  <button
                    key={ep}
                    type="button"
                    onClick={() => setEndpoint(ep)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      endpoint === ep
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    /{ep}
                  </button>
                ))}
              </div>

              {endpoint !== 'scanner' && (
                <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
                  {(['json', 'csv'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setFormat(fmt)}
                      className={`px-2.5 py-1 text-xs font-mono uppercase rounded-md transition-colors ${
                        format === fmt
                          ? 'bg-slate-800 text-slate-100'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <div className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-300 truncate">
                GET {buildUrl()}
              </div>
              <button
                type="button"
                onClick={handleRunQuery}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                {loading ? 'Fetching...' : 'Send Request'}
              </button>
            </div>
          </div>

          <pre className="p-4 text-[11px] font-mono text-slate-300 bg-slate-950/70 overflow-auto h-96 leading-relaxed">
            {responseBody || '// Click "Send Request" to inspect live JSON or CSV output from the server.'}
          </pre>
        </div>

        {/* Google Sheets Formula Builder */}
        <div className="lg:col-span-5 bg-[#111827] border border-slate-800 rounded-xl divide-y divide-slate-800/80">
          <div className="p-5">
            <h3 className="text-sm font-semibold text-slate-100">
              Google Sheets Live Formula Templates
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Paste directly into any cell to stream live quotes, candles, and full Greeks without manual CSV imports.
            </p>
          </div>

          {sheetsFormulas.map((item, idx) => (
            <div key={idx} className="p-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-200">{item.label}</span>
                <button
                  type="button"
                  onClick={() => copyText(`f-${idx}`, item.formula)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded transition-colors shrink-0"
                >
                  {copiedFormula === `f-${idx}` ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  {copiedFormula === `f-${idx}` ? 'Copied' : 'Copy'}
                </button>
              </div>
              <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg text-[11px] font-mono text-emerald-300 break-all">
                {item.formula}
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
