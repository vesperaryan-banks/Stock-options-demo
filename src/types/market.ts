export type OptionType = 'call' | 'put';
export type LegAction = 'buy' | 'sell';

export interface StockQuote {
  symbol: string;
  name: string;
  price: number;
  previousClose: number;
  change: number;
  changePercent: number;
  volume: number;
  avgVolume: number;
  high52w: number;
  low52w: number;
  sector: string;
  dividendYield: number;
  iv30: number;
  hv20: number;
  ivRank: number;
  ivPercentile: number;
  rsi14: number;
  ema20: number;
  ema50: number;
  sma200: number;
  atr14: number;
  vwap: number;
  supportLevel: number;
  resistanceLevel: number;
  expectedMove1SD: number;
  expectedMovePct: number;
  putCallRatio: number;
  dataSource: 'live-yahoo' | 'modeled-baseline';
  chainSource: 'live-chain' | 'bsm-calibrated';
  timestamp: string;
}

export interface Candle {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface OptionContract {
  occSymbol: string;
  symbol: string;
  expiration: string;
  dte: number;
  strike: number;
  type: OptionType;
  bid: number;
  ask: number;
  mid: number;
  last: number;
  volume: number;
  openInterest: number;
  iv: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
  rho: number;
  inTheMoney: boolean;
}

export interface ExpirationCycle {
  date: string;
  dte: number;
  expectedMove: number;
  expectedMovePct: number;
  atmIv: number;
  calls: OptionContract[];
  puts: OptionContract[];
}

export interface OptionsChainResponse {
  quote: StockQuote;
  candles: Candle[];
  expirations: ExpirationCycle[];
}

export interface StrategyLeg {
  id: string;
  action: LegAction;
  type: OptionType;
  strike: number;
  expiration: string;
  dte: number;
  qty: number;
  price: number;
  iv: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
}

export type StrategyPresetId =
  | 'poor-mans-covered-call'
  | 'poor-mans-covered-put'
  | 'bull-put-credit'
  | 'bear-call-credit'
  | 'cash-secured-put'
  | 'jade-lizard'
  | 'short-strangle'
  | 'bull-call-debit'
  | 'bear-put-debit'
  | 'long-call'
  | 'long-put'
  | 'call-ratio-backspread'
  | 'iron-condor'
  | 'iron-butterfly'
  | 'long-call-butterfly'
  | 'broken-wing-butterfly'
  | 'long-straddle'
  | 'long-strangle'
  | 'reverse-iron-condor'
  | 'calendar-spread'
  | 'double-diagonal'
  | 'risk-reversal'
  | 'custom';

export interface FailureMode {
  id: string;
  title: string;
  severity: 'bounded' | 'moderate' | 'catastrophic';
  triggerCondition: string;
  mechanism: string;
  mitigation: string;
}

export interface StrategyEvaluation {
  netCashflowPerShare: number; // positive = credit, negative = debit
  netCashflowTotal: number;
  minInvestment: number; // minimum capital / buying power / collateral for 1x structure
  investmentType: 'Net Debit' | 'Spread Collateral' | 'Cash-Secured' | 'Margin Req (Est.)';
  maxRoiPct: number | null; // maxProfit / minInvestment * 100
  maxProfit: number | null; // null = unlimited
  maxLoss: number | null; // null = unlimited
  breakevens: number[];
  pop: number; // 0 to 100
  expectedValue: number;
  riskRewardRatio: number | null;
  netDelta: number;
  netGamma: number;
  netTheta: number;
  netVega: number;
  curvePoints: Array<{
    price: number;
    expPnl: number;
    tZeroPnl: number;
    tMidPnl: number;
    density: number;
  }>;
  lossZones: Array<{
    fromPrice: number;
    toPrice: number;
    label: string;
    severity: 'bounded' | 'moderate' | 'catastrophic';
  }>;
  failureModes: FailureMode[];
}

export interface StrategyTemplateMeta {
  id: StrategyPresetId;
  name: string;
  category: 'Income / Credit' | 'Directional / Debit' | 'Volatility / Neutral' | 'Term Structure';
  bias: 'Bullish' | 'Bearish' | 'Neutral' | 'Volatile';
  idealIvRegime: string;
  structuralEdge: string;
  entryRules: string[];
  exitRules: string[];
}

export interface StrategyComparisonRow {
  id: StrategyPresetId;
  name: string;
  category: StrategyTemplateMeta['category'];
  bias: StrategyTemplateMeta['bias'];
  minInvestment: number;
  investmentType: StrategyEvaluation['investmentType'];
  maxProfit: number | null;
  maxLoss: number | null;
  maxRoiPct: number | null;
  riskRewardRatio: number | null;
  pop: number;
  netTheta: number;
  legsCount: number;
  auditVerdict: ProbabilityAudit['verdict'];
  auditPassed: number;
}

export interface ChecklistItem {
  id: string;
  label: string;
  status: 'pass' | 'caution' | 'fail';
  actualValue: string;
  targetRule: string;
  explanation: string;
}

export interface ProbabilityAudit {
  verdict: 'HIGH-PROBABILITY CONFIRMED' | 'CONDITIONAL — REVIEW CAUTIONS' | 'FAILS MECHANICS GATE';
  passedCount: number;
  cautionCount: number;
  failCount: number;
  totalCount: number;
  items: ChecklistItem[];
}

export interface PriceTimeHeatmap {
  daysOffsets: number[];
  dayLabels: string[];
  priceLevels: number[];
  cells: number[][]; // [priceIdx][dayIdx] = P&L in dollars
  maxProfitCell: number;
  maxLossCell: number;
}

export interface ScannerRow {
  symbol: string;
  name: string;
  price: number;
  changePercent: number;
  iv30: number;
  hv20: number;
  ivHvSpread: number;
  ivRank: number;
  rsi14: number;
  putCallRatio: number;
  expectedMovePct: number;
  trendBias: 'Bullish' | 'Bearish' | 'Range-Bound';
  suggestedStrategyId: StrategyPresetId;
  suggestedStrategyName: string;
  minInvestment: number;
  rewardRiskNumeric: number;
  entryZone: string;
  stopExit: string;
  targetExit: string;
  pop: number;
  riskReward: string;
  signalLabel: string;
  auditVerdict: ProbabilityAudit['verdict'];
  auditScore: string;
  copyTicketText: string;
}

export interface AISentimentAndSignal {
  ticker: string;
  analyzedAt: string;
  directionalBias: 'Bullish' | 'Bearish' | 'Neutral' | 'Two-Sided';
  volatilityBias: 'Sell Volatility (IV Contraction)' | 'Buy Volatility (IV Expansion)' | 'Balanced';
  conviction: 'High' | 'Moderate' | 'Low';
  summary: string;
  sentimentFactors: Array<{
    factor: string;
    stance: 'Bullish' | 'Bearish' | 'Neutral';
    impact: 'High' | 'Medium' | 'Low';
    detail: string;
  }>;
  catalystRisks: string[];
  counterThesis: string;
  recommendedTrade: {
    strategyId: StrategyPresetId;
    strategyName: string;
    thesis: string;
    entryUnderlyingZone: string;
    entryOptionLimit: string;
    stopLossRule: string;
    profitTargetRule: string;
    timeStopRule: string;
    maxRiskNote: string;
  };
  automationSignal: {
    signalType: string;
    symbol: string;
    strategy: string;
    orderType: 'NET_CREDIT_LIMIT' | 'NET_DEBIT_LIMIT';
    limitPriceEstimate: number;
    underlyingEntryMin: number;
    underlyingEntryMax: number;
    underlyingStopTrigger: number;
    takeProfitPctOfMax: number;
    maxDteHold: number;
    legs: Array<{
      action: LegAction;
      type: OptionType;
      targetDelta: number;
      strike: number;
      dte: number;
      qty: number;
    }>;
  };
  groundingSources: Array<{
    title: string;
    uri: string;
  }>;
}
