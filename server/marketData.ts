import {
  blackScholes,
  buildOrderTicketText,
  buildPresetLegs,
  evaluateProbabilityChecklist,
  evaluateStrategy,
} from '../src/lib/optionsMath.ts';
import type {
  Candle,
  ExpirationCycle,
  OptionContract,
  OptionsChainResponse,
  OptionType,
  ScannerRow,
  StockQuote,
  StrategyPresetId,
} from '../src/types/market.ts';

interface BaselineTickerMeta {
  name: string;
  price: number;
  ivBase: number;
  hvBase: number;
  sector: string;
  dividendYield: number;
  avgVolume: number;
}

export const TRACKED_UNIVERSE: Record<string, BaselineTickerMeta> = {
  SPY: {
    name: 'SPDR S&P 500 ETF Trust',
    price: 598.4,
    ivBase: 0.148,
    hvBase: 0.122,
    sector: 'Broad Market ETF',
    dividendYield: 0.0124,
    avgVolume: 54200000,
  },
  QQQ: {
    name: 'Invesco QQQ Trust',
    price: 514.75,
    ivBase: 0.194,
    hvBase: 0.168,
    sector: 'Nasdaq-100 ETF',
    dividendYield: 0.0058,
    avgVolume: 38900000,
  },
  NVDA: {
    name: 'NVIDIA Corporation',
    price: 142.65,
    ivBase: 0.485,
    hvBase: 0.412,
    sector: 'Semiconductors',
    dividendYield: 0.0003,
    avgVolume: 215000000,
  },
  AAPL: {
    name: 'Apple Inc.',
    price: 237.8,
    ivBase: 0.236,
    hvBase: 0.198,
    sector: 'Consumer Technology',
    dividendYield: 0.0044,
    avgVolume: 44100000,
  },
  TSLA: {
    name: 'Tesla, Inc.',
    price: 348.2,
    ivBase: 0.615,
    hvBase: 0.542,
    sector: 'Automotive & Energy',
    dividendYield: 0,
    avgVolume: 78500000,
  },
  AMD: {
    name: 'Advanced Micro Devices',
    price: 138.9,
    ivBase: 0.462,
    hvBase: 0.435,
    sector: 'Semiconductors',
    dividendYield: 0,
    avgVolume: 42300000,
  },
  META: {
    name: 'Meta Platforms, Inc.',
    price: 594.3,
    ivBase: 0.345,
    hvBase: 0.289,
    sector: 'Interactive Media',
    dividendYield: 0.0034,
    avgVolume: 13800000,
  },
  MSFT: {
    name: 'Microsoft Corporation',
    price: 426.5,
    ivBase: 0.228,
    hvBase: 0.195,
    sector: 'Enterprise Software',
    dividendYield: 0.0075,
    avgVolume: 19400000,
  },
  AMZN: {
    name: 'Amazon.com, Inc.',
    price: 211.4,
    ivBase: 0.312,
    hvBase: 0.264,
    sector: 'Cloud & E-Commerce',
    dividendYield: 0,
    avgVolume: 36700000,
  },
  GOOGL: {
    name: 'Alphabet Inc.',
    price: 174.25,
    ivBase: 0.288,
    hvBase: 0.249,
    sector: 'Search & Cloud',
    dividendYield: 0.0045,
    avgVolume: 24100000,
  },
  IWM: {
    name: 'iShares Russell 2000 ETF',
    price: 239.15,
    ivBase: 0.214,
    hvBase: 0.184,
    sector: 'Small Cap ETF',
    dividendYield: 0.0115,
    avgVolume: 29500000,
  },
  GLD: {
    name: 'SPDR Gold Shares',
    price: 244.6,
    ivBase: 0.168,
    hvBase: 0.151,
    sector: 'Commodities ETF',
    dividendYield: 0,
    avgVolume: 7800000,
  },
};

const CACHE_TTL_MS = 90_000;
const marketCache = new Map<string, { expiresAt: number; data: OptionsChainResponse }>();

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function computeEMA(values: number[], period: number): number {
  if (values.length === 0) return 0;
  const k = 2 / (period + 1);
  let ema = values[0];
  for (let i = 1; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
  }
  return ema;
}

function computeSMA(values: number[], period: number): number {
  if (values.length === 0) return 0;
  const slice = values.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / slice.length;
}

function computeRSI(closes: number[], period = 14): number {
  if (closes.length < period + 1) return 50;
  let gains = 0;
  let losses = 0;
  const start = closes.length - period;
  for (let i = start; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }
  const avgGain = gains / period;
  const avgLoss = losses / period;
  if (avgLoss === 0) return 85;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

function computeHV20(closes: number[]): number {
  if (closes.length < 22) return 0.25;
  const slice = closes.slice(-21);
  const returns: number[] = [];
  for (let i = 1; i < slice.length; i++) {
    if (slice[i - 1] > 0 && slice[i] > 0) {
      returns.push(Math.log(slice[i] / slice[i - 1]));
    }
  }
  if (returns.length < 2) return 0.25;
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance =
    returns.reduce((acc, r) => acc + (r - mean) * (r - mean), 0) / (returns.length - 1);
  return Math.sqrt(variance * 252);
}

function computeATR(candles: Candle[], period = 14): number {
  if (candles.length < period + 1) return 0;
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const prev = candles[i - 1];
    const tr = Math.max(
      c.high - c.low,
      Math.abs(c.high - prev.close),
      Math.abs(c.low - prev.close)
    );
    trs.push(tr);
  }
  const recent = trs.slice(-period);
  return recent.reduce((a, b) => a + b, 0) / recent.length;
}

function formatDateOffset(days: number): string {
  const dt = new Date();
  dt.setUTCDate(dt.getUTCDate() + days);
  // Snap to Friday if >= 5 days
  const day = dt.getUTCDay();
  if (days >= 5 && day !== 5) {
    const diff = (5 - day + 7) % 7;
    dt.setUTCDate(dt.getUTCDate() + diff);
  }
  return dt.toISOString().slice(0, 10);
}

function formatOccSymbol(symbol: string, expDate: string, type: OptionType, strike: number): string {
  const yymmdd = expDate.replace(/-/g, '').slice(2);
  const cp = type === 'call' ? 'C' : 'P';
  const strikeInt = Math.round(strike * 1000)
    .toString()
    .padStart(8, '0');
  return `${symbol.padEnd(6, ' ').trim()}${yymmdd}${cp}${strikeInt}`;
}

function getStrikeIncrement(price: number): number {
  if (price < 25) return 0.5;
  if (price < 75) return 1;
  if (price < 180) return 2.5;
  if (price < 400) return 5;
  return 5;
}

function generateBaselineCandles(symbol: string, meta: BaselineTickerMeta): Candle[] {
  const rand = seededRandom(hashString(symbol));
  const totalDays = 252;
  const candles: Candle[] = [];
  let p = meta.price * (0.82 + rand() * 0.12);
  const dailyVol = meta.hvBase / Math.sqrt(252);

  for (let i = totalDays; i >= 0; i--) {
    const dt = new Date();
    dt.setUTCDate(dt.getUTCDate() - i);
    if (dt.getUTCDay() === 0 || dt.getUTCDay() === 6) continue;

    // Gentle drift toward target meta.price in final 30 bars
    const pull = i < 40 ? ((meta.price - p) / meta.price) * 0.06 : 0.0004;
    const shock = (rand() - 0.49) * 2.1 * dailyVol;
    const open = p;
    const close = Math.max(5, open * (1 + pull + shock));
    const high = Math.max(open, close) * (1 + rand() * dailyVol * 0.85);
    const low = Math.min(open, close) * (1 - rand() * dailyVol * 0.85);
    const volume = Math.round(meta.avgVolume * (0.65 + rand() * 0.85));

    candles.push({
      date: dt.toISOString().slice(0, 10),
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume,
    });
    p = close;
  }

  // Ensure final candle aligns cleanly with meta.price
  if (candles.length > 0) {
    const last = candles[candles.length - 1];
    last.close = meta.price;
    last.high = Math.max(last.high, meta.price);
    last.low = Math.min(last.low, meta.price);
  }
  return candles;
}

interface YahooChartResult {
  meta?: {
    regularMarketPrice?: number;
    chartPreviousClose?: number;
    previousClose?: number;
    fiftyTwoWeekHigh?: number;
    fiftyTwoWeekLow?: number;
    longName?: string;
    shortName?: string;
    regularMarketVolume?: number;
  };
  timestamp?: number[];
  indicators?: {
    quote?: Array<{
      open?: Array<number | null>;
      high?: Array<number | null>;
      low?: Array<number | null>;
      close?: Array<number | null>;
      volume?: Array<number | null>;
    }>;
  };
}

async function fetchYahooChart(symbol: string): Promise<{
  price: number;
  previousClose: number;
  name: string;
  high52w: number;
  low52w: number;
  volume: number;
  candles: Candle[];
} | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      symbol
    )}?range=1y&interval=1d`;
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as { chart?: { result?: YahooChartResult[] } };
    const result = json.chart?.result?.[0];
    if (!result || !result.timestamp || !result.indicators?.quote?.[0]) return null;

    const ts = result.timestamp;
    const q = result.indicators.quote[0];
    const candles: Candle[] = [];

    for (let i = 0; i < ts.length; i++) {
      const o = q.open?.[i];
      const h = q.high?.[i];
      const l = q.low?.[i];
      const c = q.close?.[i];
      const v = q.volume?.[i];
      if (o != null && h != null && l != null && c != null && c > 0) {
        candles.push({
          date: new Date(ts[i] * 1000).toISOString().slice(0, 10),
          open: Number(o.toFixed(2)),
          high: Number(h.toFixed(2)),
          low: Number(l.toFixed(2)),
          close: Number(c.toFixed(2)),
          volume: Math.round(v ?? 0),
        });
      }
    }

    if (candles.length < 10) return null;
    const lastCandle = candles[candles.length - 1];
    const prevCandle = candles[candles.length - 2] ?? lastCandle;
    const price = Number((result.meta?.regularMarketPrice ?? lastCandle.close).toFixed(2));
    const previousClose = Number(
      (result.meta?.chartPreviousClose ?? result.meta?.previousClose ?? prevCandle.close).toFixed(2)
    );
    const high52w = Number(
      (result.meta?.fiftyTwoWeekHigh ?? Math.max(...candles.map((c) => c.high))).toFixed(2)
    );
    const low52w = Number(
      (result.meta?.fiftyTwoWeekLow ?? Math.min(...candles.map((c) => c.low))).toFixed(2)
    );

    return {
      price,
      previousClose,
      name: result.meta?.shortName || result.meta?.longName || `${symbol} Equity`,
      high52w,
      low52w,
      volume: result.meta?.regularMarketVolume ?? lastCandle.volume,
      candles,
    };
  } catch {
    return null;
  }
}

function buildCalibratedOptionsChain(
  symbol: string,
  spot: number,
  iv30: number,
  dividendYield: number,
  avgVolume: number
): { expirations: ExpirationCycle[]; putCallRatio: number } {
  const targetDtes = [7, 14, 30, 45, 60, 90, 180, 270];
  const step = getStrikeIncrement(spot);
  const centerStrike = Math.round(spot / step) * step;
  const strikeOffsets = Array.from({ length: 33 }, (_, i) => i - 16); // -16 to +16 strikes
  const strikes = strikeOffsets
    .map((off) => Number((centerStrike + off * step).toFixed(2)))
    .filter((k) => k > 0.5);

  const r = 0.0425;
  const rand = seededRandom(hashString(`${symbol}-${Math.round(spot)}`));

  let totalPutVol = 0;
  let totalCallVol = 0;

  const expirations: ExpirationCycle[] = targetDtes.map((dte, cycleIdx) => {
    const expDate = formatDateOffset(dte);
    const T = dte / 365;
    // Slight term structure slope (contango or mild backwardation for high IV)
    const termMult = 1 + (cycleIdx - 2) * 0.022;
    const atmIv = Math.max(0.08, iv30 * termMult);
    const expectedMove = Number((spot * atmIv * Math.sqrt(T)).toFixed(2));
    const expectedMovePct = Number(((expectedMove / spot) * 100).toFixed(2));

    const calls: OptionContract[] = [];
    const puts: OptionContract[] = [];

    for (const strike of strikes) {
      const moneyness = Math.log(strike / spot); // negative for OTM puts, positive for OTM calls
      // Volatility smile + negative skew (OTM puts carry higher IV)
      const skewIv =
        atmIv *
        (1 + (moneyness < 0 ? Math.abs(moneyness) * 1.45 : moneyness * 0.45) + moneyness * moneyness * 1.8);
      const contractIv = Number(Math.min(1.6, Math.max(0.07, skewIv)).toFixed(4));

      const callBsm = blackScholes(spot, strike, T, r, dividendYield, contractIv, 'call');
      const putBsm = blackScholes(spot, strike, T, r, dividendYield, contractIv, 'put');

      const distancePct = Math.abs(strike - spot) / spot;
      const liquidityDecay = Math.exp(-distancePct * 14);
      const baseLiq = Math.max(25, Math.round((avgVolume / 22000) * liquidityDecay * (cycleIdx === 2 ? 1.5 : 0.9)));

      const callVol = Math.max(4, Math.round(baseLiq * (0.5 + rand() * 1.1)));
      const callOi = Math.max(20, Math.round(callVol * (2.8 + rand() * 4.2)));
      const putVol = Math.max(4, Math.round(baseLiq * (0.55 + rand() * 1.15)));
      const putOi = Math.max(20, Math.round(putVol * (3.0 + rand() * 4.5)));

      totalCallVol += callVol;
      totalPutVol += putVol;

      const makeBidAsk = (theo: number) => {
        const safeMid = Math.max(0.02, Number(theo.toFixed(2)));
        const halfSpread = Math.max(0.01, Number((safeMid * 0.022 + 0.01).toFixed(2)));
        const bid = Math.max(0.01, Number((safeMid - halfSpread).toFixed(2)));
        const ask = Number((safeMid + halfSpread).toFixed(2));
        return { bid, ask, mid: Number(((bid + ask) / 2).toFixed(2)) };
      };

      const cBa = makeBidAsk(callBsm.price);
      const pBa = makeBidAsk(putBsm.price);

      calls.push({
        occSymbol: formatOccSymbol(symbol, expDate, 'call', strike),
        symbol,
        expiration: expDate,
        dte,
        strike,
        type: 'call',
        bid: cBa.bid,
        ask: cBa.ask,
        mid: cBa.mid,
        last: cBa.mid,
        volume: callVol,
        openInterest: callOi,
        iv: contractIv,
        delta: Number(callBsm.delta.toFixed(3)),
        gamma: Number(callBsm.gamma.toFixed(4)),
        theta: Number(callBsm.theta.toFixed(3)),
        vega: Number(callBsm.vega.toFixed(3)),
        rho: Number(callBsm.rho.toFixed(3)),
        inTheMoney: spot > strike,
      });

      puts.push({
        occSymbol: formatOccSymbol(symbol, expDate, 'put', strike),
        symbol,
        expiration: expDate,
        dte,
        strike,
        type: 'put',
        bid: pBa.bid,
        ask: pBa.ask,
        mid: pBa.mid,
        last: pBa.mid,
        volume: putVol,
        openInterest: putOi,
        iv: Number((contractIv * 1.015).toFixed(4)),
        delta: Number(putBsm.delta.toFixed(3)),
        gamma: Number(putBsm.gamma.toFixed(4)),
        theta: Number(putBsm.theta.toFixed(3)),
        vega: Number(putBsm.vega.toFixed(3)),
        rho: Number(putBsm.rho.toFixed(3)),
        inTheMoney: spot < strike,
      });
    }

    return {
      date: expDate,
      dte,
      expectedMove,
      expectedMovePct,
      atmIv: Number((atmIv * 100).toFixed(1)),
      calls,
      puts,
    };
  });

  const putCallRatio = totalCallVol > 0 ? Number((totalPutVol / totalCallVol).toFixed(2)) : 0.92;
  return { expirations, putCallRatio };
}

export async function getMarketBundle(rawSymbol: string): Promise<OptionsChainResponse> {
  const symbol = rawSymbol.trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '') || 'SPY';
  const cached = marketCache.get(symbol);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const meta = TRACKED_UNIVERSE[symbol] ?? {
    name: `${symbol} Corp.`,
    price: 85 + (hashString(symbol) % 320),
    ivBase: 0.34,
    hvBase: 0.29,
    sector: 'U.S. Equities',
    dividendYield: 0.005,
    avgVolume: 12000000,
  };

  const live = await fetchYahooChart(symbol);
  const candles = live?.candles ?? generateBaselineCandles(symbol, meta);
  const closes = candles.map((c) => c.close);

  const price = live?.price ?? closes[closes.length - 1];
  const previousClose = live?.previousClose ?? (closes[closes.length - 2] ?? price);
  const change = Number((price - previousClose).toFixed(2));
  const changePercent = previousClose > 0 ? Number(((change / previousClose) * 100).toFixed(2)) : 0;

  const hv20Raw = computeHV20(closes);
  const hv20 = Number((hv20Raw * 100).toFixed(1));
  // Estimate 30-day IV anchored to realized vol + structural risk premium
  const ivPremiumRatio = meta.ivBase / Math.max(0.08, meta.hvBase);
  const iv30Dec = Math.min(1.2, Math.max(0.1, hv20Raw * ivPremiumRatio));
  const iv30 = Number((iv30Dec * 100).toFixed(1));

  // Estimate IV Rank from rolling 20-day realized vol dispersion across the year
  const rollingHvs: number[] = [];
  for (let i = 22; i < closes.length; i += 5) {
    rollingHvs.push(computeHV20(closes.slice(0, i)) * ivPremiumRatio);
  }
  const minHv = rollingHvs.length ? Math.min(...rollingHvs) * 0.88 : iv30Dec * 0.7;
  const maxHv = rollingHvs.length ? Math.max(...rollingHvs) * 1.15 : iv30Dec * 1.45;
  const ivRankRaw =
    maxHv > minHv ? ((iv30Dec - minHv) / (maxHv - minHv)) * 100 : 48;
  const ivRank = Math.round(Math.min(98, Math.max(4, ivRankRaw)));
  const ivPercentile = Math.round(
    Math.min(99, Math.max(5, rollingHvs.filter((v) => v <= iv30Dec).length / Math.max(1, rollingHvs.length) * 100))
  );

  const rsi14 = Number(computeRSI(closes, 14).toFixed(1));
  const ema20 = Number(computeEMA(closes.slice(-60), 20).toFixed(2));
  const ema50 = Number(computeEMA(closes.slice(-120), 50).toFixed(2));
  const sma200 = Number(computeSMA(closes, 200).toFixed(2));
  const atr14 = Number(computeATR(candles, 14).toFixed(2));
  const recent20 = candles.slice(-20);
  const supportLevel = Number(Math.min(...recent20.map((c) => c.low)).toFixed(2));
  const resistanceLevel = Number(Math.max(...recent20.map((c) => c.high)).toFixed(2));
  const vwap = Number(
    (
      recent20.slice(-5).reduce((acc, c) => acc + ((c.high + c.low + c.close) / 3) * c.volume, 0) /
      Math.max(
        1,
        recent20.slice(-5).reduce((acc, c) => acc + c.volume, 0)
      )
    ).toFixed(2)
  );

  const expectedMove1SD = Number((price * iv30Dec * Math.sqrt(30 / 365)).toFixed(2));
  const expectedMovePct = Number(((expectedMove1SD / price) * 100).toFixed(2));

  const { expirations, putCallRatio } = buildCalibratedOptionsChain(
    symbol,
    price,
    iv30Dec,
    meta.dividendYield,
    meta.avgVolume
  );

  const quote: StockQuote = {
    symbol,
    name: live?.name ?? meta.name,
    price,
    previousClose,
    change,
    changePercent,
    volume: live?.volume ?? candles[candles.length - 1]?.volume ?? meta.avgVolume,
    avgVolume: meta.avgVolume,
    high52w: live?.high52w ?? Number(Math.max(...candles.map((c) => c.high)).toFixed(2)),
    low52w: live?.low52w ?? Number(Math.min(...candles.map((c) => c.low)).toFixed(2)),
    sector: meta.sector,
    dividendYield: meta.dividendYield,
    iv30,
    hv20,
    ivRank,
    ivPercentile,
    rsi14,
    ema20,
    ema50,
    sma200,
    atr14,
    vwap,
    supportLevel,
    resistanceLevel,
    expectedMove1SD,
    expectedMovePct,
    putCallRatio,
    dataSource: live ? 'live-yahoo' : 'modeled-baseline',
    chainSource: 'bsm-calibrated',
    timestamp: new Date().toISOString(),
  };

  const bundle: OptionsChainResponse = {
    quote,
    candles: candles.slice(-90),
    expirations,
  };

  marketCache.set(symbol, { expiresAt: Date.now() + CACHE_TTL_MS, data: bundle });
  return bundle;
}

export async function getScannerRows(): Promise<ScannerRow[]> {
  const symbols = Object.keys(TRACKED_UNIVERSE);
  const bundles = await Promise.all(symbols.map((sym) => getMarketBundle(sym)));

  return bundles.map(({ quote, expirations }) => {
    const ivHvSpread = Number((quote.iv30 - quote.hv20).toFixed(1));
    const aboveEma20 = quote.price >= quote.ema20;
    const aboveEma50 = quote.price >= quote.ema50;

    let trendBias: ScannerRow['trendBias'] = 'Range-Bound';
    if (aboveEma20 && aboveEma50 && quote.rsi14 > 52) trendBias = 'Bullish';
    else if (!aboveEma20 && !aboveEma50 && quote.rsi14 < 48) trendBias = 'Bearish';

    let suggestedStrategyId: StrategyPresetId = 'iron-condor';
    let suggestedStrategyName = 'Iron Condor';
    let signalLabel = 'Volatility Risk Premium';
    let entryZone = `$${quote.supportLevel.toFixed(2)} – $${quote.resistanceLevel.toFixed(2)}`;
    let stopExit = `±$${quote.expectedMove1SD.toFixed(2)} or 2x credit`;
    let targetExit = '50% max credit / 21 DTE';

    if (quote.ivRank >= 50 && trendBias === 'Bullish') {
      suggestedStrategyId = 'bull-put-credit';
      suggestedStrategyName = 'Bull Put Credit Spread';
      signalLabel = 'High-IV Bullish Support';
      entryZone = `Pullback to $${quote.ema20.toFixed(2)} (EMA20)`;
      stopExit = `Break below $${quote.supportLevel.toFixed(2)}`;
      targetExit = '50% credit received';
    } else if (quote.ivRank >= 50 && trendBias === 'Bearish') {
      suggestedStrategyId = 'bear-call-credit';
      suggestedStrategyName = 'Bear Call Credit Spread';
      signalLabel = 'High-IV Resistance Rejection';
      entryZone = `Bounce near $${quote.ema20.toFixed(2)}–$${quote.resistanceLevel.toFixed(2)}`;
      stopExit = `Close above $${quote.resistanceLevel.toFixed(2)}`;
      targetExit = '50% credit received';
    } else if (quote.ivRank < 30 && trendBias === 'Bullish') {
      suggestedStrategyId = 'bull-call-debit';
      suggestedStrategyName = 'Bull Call Debit Spread';
      signalLabel = 'Low-IV Trend Breakout';
      entryZone = `Above $${quote.vwap.toFixed(2)} VWAP`;
      stopExit = `Close below $${quote.ema20.toFixed(2)}`;
      targetExit = '65% max spread width';
    } else if (quote.ivRank < 30 && trendBias === 'Bearish') {
      suggestedStrategyId = 'bear-put-debit';
      suggestedStrategyName = 'Bear Put Debit Spread';
      signalLabel = 'Low-IV Breakdown Setup';
      entryZone = `Below $${quote.vwap.toFixed(2)} VWAP`;
      stopExit = `Reclaim above $${quote.ema20.toFixed(2)}`;
      targetExit = '65% max spread width';
    } else if (quote.ivRank < 20) {
      suggestedStrategyId = 'long-straddle';
      suggestedStrategyName = 'Long Straddle';
      signalLabel = 'Compressed Vol Expansion';
      entryZone = `Spot $${quote.price.toFixed(2)} compression`;
      stopExit = '-35% debit / 10 DTE';
      targetExit = '+40% ROI on impulse';
    }

    const legs = buildPresetLegs(suggestedStrategyId, quote, expirations);
    const ev = evaluateStrategy(legs, quote);
    const audit = evaluateProbabilityChecklist(legs, quote, ev, suggestedStrategyId);
    const copyTicketText = buildOrderTicketText(
      quote,
      suggestedStrategyName,
      legs,
      ev,
      audit
    );
    const rewardRiskNumeric = ev.riskRewardRatio !== null ? ev.riskRewardRatio : 99;
    const riskReward =
      ev.riskRewardRatio !== null ? `${ev.riskRewardRatio.toFixed(2)}x` : 'Uncapped';

    return {
      symbol: quote.symbol,
      name: quote.name,
      price: quote.price,
      changePercent: quote.changePercent,
      iv30: quote.iv30,
      hv20: quote.hv20,
      ivHvSpread,
      ivRank: quote.ivRank,
      rsi14: quote.rsi14,
      putCallRatio: quote.putCallRatio,
      expectedMovePct: quote.expectedMovePct,
      trendBias,
      suggestedStrategyId,
      suggestedStrategyName,
      minInvestment: ev.minInvestment,
      rewardRiskNumeric,
      entryZone,
      stopExit,
      targetExit,
      pop: Math.round(ev.pop),
      riskReward,
      signalLabel,
      auditVerdict: audit.verdict,
      auditScore: `${audit.passedCount}/${audit.totalCount}`,
      copyTicketText,
    };
  });
}

export function contractsToCsv(contracts: OptionContract[]): string {
  const headers = [
    'occSymbol',
    'symbol',
    'expiration',
    'dte',
    'type',
    'strike',
    'bid',
    'ask',
    'mid',
    'volume',
    'openInterest',
    'iv',
    'delta',
    'gamma',
    'theta',
    'vega',
  ];
  const rows = contracts.map((c) =>
    [
      c.occSymbol,
      c.symbol,
      c.expiration,
      c.dte,
      c.type,
      c.strike,
      c.bid,
      c.ask,
      c.mid,
      c.volume,
      c.openInterest,
      c.iv,
      c.delta,
      c.gamma,
      c.theta,
      c.vega,
    ].join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}
