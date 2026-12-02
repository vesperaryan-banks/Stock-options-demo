import type {
  ChecklistItem,
  ExpirationCycle,
  FailureMode,
  OptionContract,
  OptionType,
  PriceTimeHeatmap,
  ProbabilityAudit,
  StockQuote,
  StrategyComparisonRow,
  StrategyEvaluation,
  StrategyLeg,
  StrategyPresetId,
  StrategyTemplateMeta,
} from '../types/market.ts';

// Standard Normal CDF (Abramowitz & Stegun approximation, max error < 7.5e-8)
export function normCDF(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327 * Math.exp((-x * x) / 2);
  const p =
    d *
    t *
    (0.31938153 +
      t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - p : p;
}

export function normPDF(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

export function blackScholes(
  S: number,
  K: number,
  T: number,
  r: number,
  q: number,
  sigma: number,
  type: OptionType
): {
  price: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
  rho: number;
} {
  const safeT = Math.max(T, 1e-6);
  const safeSigma = Math.max(sigma, 0.01);
  const sqrtT = Math.sqrt(safeT);
  const d1 =
    (Math.log(S / K) + (r - q + 0.5 * safeSigma * safeSigma) * safeT) /
    (safeSigma * sqrtT);
  const d2 = d1 - safeSigma * sqrtT;

  const expQT = Math.exp(-q * safeT);
  const expRT = Math.exp(-r * safeT);
  const pdfD1 = normPDF(d1);

  if (T <= 1e-5) {
    const intrinsic = type === 'call' ? Math.max(0, S - K) : Math.max(0, K - S);
    const delta =
      type === 'call' ? (S > K ? 1 : S === K ? 0.5 : 0) : S < K ? -1 : S === K ? -0.5 : 0;
    return { price: intrinsic, delta, gamma: 0, theta: 0, vega: 0, rho: 0 };
  }

  let price: number;
  let delta: number;
  let thetaAnnual: number;
  let rhoAnnual: number;

  if (type === 'call') {
    price = S * expQT * normCDF(d1) - K * expRT * normCDF(d2);
    delta = expQT * normCDF(d1);
    thetaAnnual =
      -(S * expQT * pdfD1 * safeSigma) / (2 * sqrtT) -
      r * K * expRT * normCDF(d2) +
      q * S * expQT * normCDF(d1);
    rhoAnnual = K * safeT * expRT * normCDF(d2);
  } else {
    price = K * expRT * normCDF(-d2) - S * expQT * normCDF(-d1);
    delta = expQT * (normCDF(d1) - 1);
    thetaAnnual =
      -(S * expQT * pdfD1 * safeSigma) / (2 * sqrtT) +
      r * K * expRT * normCDF(-d2) -
      q * S * expQT * normCDF(-d1);
    rhoAnnual = -K * safeT * expRT * normCDF(-d2);
  }

  const gamma = (expQT * pdfD1) / (S * safeSigma * sqrtT);
  const vega = (S * expQT * pdfD1 * sqrtT) / 100; // per 1% IV change
  const theta = thetaAnnual / 365; // per calendar day
  const rho = rhoAnnual / 100;

  return {
    price: Math.max(0, price),
    delta,
    gamma,
    theta,
    vega,
    rho,
  };
}

export const STRATEGY_TEMPLATES: Record<StrategyPresetId, StrategyTemplateMeta> = {
  'poor-mans-covered-call': {
    id: 'poor-mans-covered-call',
    name: "Poor Man's Covered Call (PMCC)",
    category: 'Term Structure',
    bias: 'Bullish',
    idealIvRegime: 'Low-to-moderate LEAP IV with higher near-term front-month IV',
    structuralEdge:
      'Substitutes 100 shares with a deep ITM LEAP Call (~0.80 Delta, 180+ DTE) for capital-efficient leverage, then sells repeated 30 DTE OTM Calls (~0.30 Delta) to harvest theta.',
    entryRules: [
      'Buy a 180–270 DTE deep ITM Call (≥ 0.78 Delta) with minimal extrinsic value.',
      'Sell a 30–45 DTE OTM Call (0.25–0.32 Delta) where Strike Width (Short − Long) > Net Debit Paid so an upside rally never locks in a loss.',
      'Confirm no ex-dividend date exceeds the short call remaining extrinsic value.',
    ],
    exitRules: [
      'Take Profit: Buy back the short call at 50%–65% max decay and roll to next cycle.',
      'Upside Defense: If short call approaches ITM, roll up and out for a net credit or close entire diagonal for profit.',
      'Downside Stop: Exit the LEAP if long-term trend support breaks (e.g., 50 EMA / 25% LEAP drawdown).',
    ],
  },
  'poor-mans-covered-put': {
    id: 'poor-mans-covered-put',
    name: "Poor Man's Covered Put (PMCP)",
    category: 'Term Structure',
    bias: 'Bearish',
    idealIvRegime: 'Moderate back-month IV with bearish trend continuation',
    structuralEdge:
      'Replaces short stock borrow with a deep ITM LEAP Put (~-0.80 Delta, 180+ DTE) and sells 30 DTE OTM Puts against it to finance carry and reduce cost basis.',
    entryRules: [
      'Buy a 180–270 DTE deep ITM Put (≤ -0.78 Delta).',
      'Sell a 30 DTE OTM Put (-0.25 to -0.32 Delta) ensuring (Long Put Strike − Short Put Strike) > Net Debit Paid.',
      'Deploy when underlying trades below 20/50 EMA resistance.',
    ],
    exitRules: [
      'Take Profit: Close short put at 50% decay and re-sell next monthly cycle.',
      'Upside Stop: Close structure if stock reclaims key daily resistance.',
      'Downside Roll: Roll short put down and out if tested before 14 DTE.',
    ],
  },
  'bull-put-credit': {
    id: 'bull-put-credit',
    name: 'Bull Put Credit Spread',
    category: 'Income / Credit',
    bias: 'Bullish',
    idealIvRegime: 'Elevated IV Rank (> 40) where puts carry rich skew premium',
    structuralEdge:
      'Collects upfront net credit by selling an OTM put near support and capping tail risk with a lower long put. Wins if the stock rises, stays flat, or drifts down slightly above the short strike.',
    entryRules: [
      'Target 30–45 DTE to capture the steepest theta decay curve without extreme gamma.',
      'Anchor short put at 0.20–0.30 Delta (roughly 1 standard deviation or below key support).',
      'Collect at least 25%–33% of the spread width as net credit for favorable risk/reward.',
    ],
    exitRules: [
      'Take Profit: Close automatically at 50% of max credit received.',
      'Mechanical Stop: Exit or roll if loss reaches 1.5x–2.0x credit received or short strike breaches 0.45 Delta.',
      'Time Stop: Close or roll at 21 DTE to avoid late-cycle gamma acceleration.',
    ],
  },
  'bear-call-credit': {
    id: 'bear-call-credit',
    name: 'Bear Call Credit Spread',
    category: 'Income / Credit',
    bias: 'Bearish',
    idealIvRegime: 'High IV Rank (> 45) below major resistance or post-spike exhaustion',
    structuralEdge:
      'Sells an OTM call above overhead resistance while buying a higher strike call for defined protection. Profits from time decay, IV contraction, and price remaining below the short strike.',
    entryRules: [
      'Select 30–45 DTE expiration and place short call above technical resistance (0.20–0.28 Delta).',
      'Confirm no imminent binary catalyst (earnings) inside the expiration window unless intentional.',
      'Ensure net credit is at least 25% of strike width.',
    ],
    exitRules: [
      'Take Profit: GTC limit buy-to-close at 50% of initial credit.',
      'Mechanical Stop: Exit immediately if underlying closes decisively above resistance / breakeven.',
      'Time Stop: Manage or close by 21 DTE to mitigate pin risk.',
    ],
  },
  'cash-secured-put': {
    id: 'cash-secured-put',
    name: 'Cash-Secured Put (Wheel)',
    category: 'Income / Credit',
    bias: 'Bullish',
    idealIvRegime: 'High IV Rank (> 45) on equities you are willing to own',
    structuralEdge:
      'Collects full put skew premium with no debit drag from a long wing. Acquires shares at an effective discount (Strike − Credit) if assigned.',
    entryRules: [
      'Sell 30–45 DTE OTM Put at 0.25–0.30 Delta at major technical support.',
      'Maintain 100% cash collateral (Strike × 100) to avoid forced margin liquidation.',
      'Avoid selling directly ahead of binary earnings unless sizing for assignment.',
    ],
    exitRules: [
      'Take Profit: Close at 50% of credit received.',
      'Assignment Plan: Accept shares or roll down and out at 21 DTE for an additional credit.',
      'Fundamental Stop: Exit if thesis breaks (unlike spreads, downside extends toward zero).',
    ],
  },
  'jade-lizard': {
    id: 'jade-lizard',
    name: 'Jade Lizard',
    category: 'Income / Credit',
    bias: 'Bullish',
    idealIvRegime: 'High IV Rank (> 50) with bullish/neutral skew',
    structuralEdge:
      'Sells an OTM put combined with a Bear Call Credit Spread where total net credit exceeds the call spread width. This mathematically eliminates all upside risk.',
    entryRules: [
      'Total net credit MUST be strictly greater than the Bear Call Spread width.',
      'Place short put around 0.25 Delta and short call spread around 0.25/0.15 Delta at 35–45 DTE.',
      'Confirm willingness to manage or hedge the naked downside put.',
    ],
    exitRules: [
      'Take Profit: Close full position at 50% of total credit collected.',
      'Stop Loss: Exit or convert into an Iron Condor by buying a protective put if support breaks.',
      'Time Stop: Roll or close at 21 DTE.',
    ],
  },
  'short-strangle': {
    id: 'short-strangle',
    name: 'Short Strangle',
    category: 'Income / Credit',
    bias: 'Neutral',
    idealIvRegime: 'Extreme IV Rank (> 65) expecting sharp volatility contraction',
    structuralEdge:
      'Sells both an OTM Put and OTM Call without protective wings for maximum credit and wide breakevens—at the cost of uncapped tail risk on extreme gaps.',
    entryRules: [
      'Only deploy on liquid underlyings when IV Rank > 60 and IV30 significantly exceeds HV20.',
      'Position short strikes at 0.16 Delta (~1σ expected move) at 45 DTE.',
      'Size strictly so buying-power expansion during a 2σ move stays under 5% of account.',
    ],
    exitRules: [
      'Take Profit: Close at 50% max credit.',
      'Mechanical Defense: Roll untested side toward spot or exit if total loss hits 2x credit.',
      'Time Stop: Manage at 21 DTE without exception.',
    ],
  },
  'iron-condor': {
    id: 'iron-condor',
    name: 'Iron Condor',
    category: 'Volatility / Neutral',
    bias: 'Neutral',
    idealIvRegime: 'High IV Rank (> 50) in range-bound or post-earnings regimes',
    structuralEdge:
      'Combines a Bull Put Spread and Bear Call Spread into a single margin-efficient range trade. Capitalizes on realized volatility coming in lower than implied volatility.',
    entryRules: [
      'Position short strikes near ±1σ expected move (0.16–0.20 Delta each side) at 35–45 DTE.',
      'Collect total combined credit equal to at least 30% of the widest wing.',
      'Verify IV30 exceeds 20-day Historical Volatility (positive Volatility Risk Premium).',
    ],
    exitRules: [
      'Take Profit: Close the entire structure at 40%–50% of max credit.',
      'Defense Trigger: Roll the untested side closer if one short strike reaches 0.35 Delta, or exit at 2x credit loss.',
      'Time Stop: Exit unconditionally by 14–21 DTE.',
    ],
  },
  'iron-butterfly': {
    id: 'iron-butterfly',
    name: 'Iron Butterfly',
    category: 'Volatility / Neutral',
    bias: 'Neutral',
    idealIvRegime: 'Very high IV Rank (> 60) expecting a tight pin near spot',
    structuralEdge:
      'Sells both the ATM Call and ATM Put while buying OTM wings. Generates maximum upfront credit at the center strike, squeezing risk/reward at the cost of narrower breakevens.',
    entryRules: [
      'Sell ATM Call and ATM Put at spot strike (30–45 DTE) and buy symmetric OTM wings.',
      'Verify collected credit covers at least 55%–65% of the wing width.',
      'Best used when spot sits inside heavy dealer gamma / open-interest pin zone.',
    ],
    exitRules: [
      'Take Profit: Target 25%–35% of max credit (realized faster than an Iron Condor).',
      'Stop Loss: Close if underlying breaks outside the wing breakevens.',
      'Time Stop: Exit by 14–21 DTE before center pin gamma spikes.',
    ],
  },
  'long-call-butterfly': {
    id: 'long-call-butterfly',
    name: 'Long Call Butterfly',
    category: 'Volatility / Neutral',
    bias: 'Neutral',
    idealIvRegime: 'Moderate-to-high IV targeting a low-cost directional or pin target',
    structuralEdge:
      'Buys 1 lower call, sells 2 body calls, and buys 1 upper call for a tiny net debit. Delivers explosive 5:1–10:1 payoff if spot settles near the short body strike.',
    entryRules: [
      'Center the 2x short body at a major technical magnet or expected target strike (14–30 DTE).',
      'Pay no more than 15%–25% of one wing width as net debit.',
      'Confirm symmetric liquidity across all 3 strikes.',
    ],
    exitRules: [
      'Take Profit: Scale out at 100%–200% return on debit when spot hovers near the tent peak.',
      'Stop Loss: Max loss is strictly capped at the small debit paid.',
      'Time Stop: Do not hold through final 48 hours due to 2x short-strike assignment/pin risk.',
    ],
  },
  'broken-wing-butterfly': {
    id: 'broken-wing-butterfly',
    name: 'Broken Wing Butterfly (Put)',
    category: 'Volatility / Neutral',
    bias: 'Bullish',
    idealIvRegime: 'Elevated put skew allowing net-credit entry with zero upside risk',
    structuralEdge:
      'Skips a strike on the protective downside wing so the structure opens for a small net credit. Eliminates all risk in one direction while creating a high-payoff tent at the short strike.',
    entryRules: [
      'Buy 1 ITM/ATM Put, sell 2 OTM Puts, and buy 1 further OTM Put spaced wider (skip-strike).',
      'Require a net credit (or near-zero debit) so upside rally locks in positive P&L.',
      'Place the 2x short strike near strong support at 30–45 DTE.',
    ],
    exitRules: [
      'Take Profit: Close at 25%–40% of max tent profit or if spot pins the short strike.',
      'Downside Stop: Exit before spot breaches the wide broken-wing breakeven.',
      'Time Stop: Close by 14 DTE to avoid 2x short put gamma risk.',
    ],
  },
  'bull-call-debit': {
    id: 'bull-call-debit',
    name: 'Bull Call Debit Spread',
    category: 'Directional / Debit',
    bias: 'Bullish',
    idealIvRegime: 'Low-to-moderate IV Rank (< 35) ahead of a breakout or trend continuation',
    structuralEdge:
      'Buys an ITM/ATM call and sells an OTM call to finance extrinsic cost and reduce theta drag. Cuts capital outlay compared to a naked long call while giving a closer breakeven.',
    entryRules: [
      'Buy 0.60–0.65 Delta call and sell 0.30–0.35 Delta call at 30–60 DTE.',
      'Pay no more than 45%–55% of strike width so reward matches or exceeds risk.',
      'Enter on pullbacks to VWAP / 20 EMA with bullish momentum confirmation.',
    ],
    exitRules: [
      'Take Profit: Scale out at 60%–75% of maximum potential spread value.',
      'Stop Loss: Exit if the underlying breaks below entry support or spread loses 40%–50% of debit paid.',
      'Time Stop: Do not hold losing debit spreads inside 14 DTE.',
    ],
  },
  'bear-put-debit': {
    id: 'bear-put-debit',
    name: 'Bear Put Debit Spread',
    category: 'Directional / Debit',
    bias: 'Bearish',
    idealIvRegime: 'Low-to-moderate IV (< 40) when expecting downside continuation',
    structuralEdge:
      'Pairs an ITM/ATM long put with a lower-strike short put to offset steep put skew and reduce time decay. Delivers defined-risk downside leverage.',
    entryRules: [
      'Buy 0.60 Delta put and sell 0.30 Delta put at 30–45 DTE.',
      'Keep net debit under 50% of strike width to preserve ≥ 1:1 reward-to-risk.',
      'Enter on failed resistance retests or breakdown below 20 EMA.',
    ],
    exitRules: [
      'Take Profit: Close at 60%–75% of max spread profit near downside support.',
      'Stop Loss: Cut at 45% loss of debit paid or reclaim of breakdown level.',
      'Time Stop: Close by 14 DTE before theta accelerates on the long leg.',
    ],
  },
  'long-call': {
    id: 'long-call',
    name: 'Long Call',
    category: 'Directional / Debit',
    bias: 'Bullish',
    idealIvRegime: 'Low IV Rank (< 25) entering an accelerating upside breakout',
    structuralEdge:
      'Uncapped convex upside participation with defined capital outlay capped at the debit paid. Benefits from both rising spot and expanding implied volatility.',
    entryRules: [
      'Buy 0.55–0.70 Delta call with ≥ 45 DTE to minimize daily theta bleed.',
      'Verify IV Rank is low (< 30) so you are not overpaying for extrinsic premium.',
      'Enter only on confirmed momentum triggers above VWAP / resistance.',
    ],
    exitRules: [
      'Take Profit: Scale out at +50% to +100% ROI or trail stops under 20 EMA.',
      'Stop Loss: Cut at -35% to -45% of option premium or technical invalidation.',
      'Time Stop: Exit or roll before 21 DTE when theta decay steepens.',
    ],
  },
  'long-put': {
    id: 'long-put',
    name: 'Long Put',
    category: 'Directional / Debit',
    bias: 'Bearish',
    idealIvRegime: 'Low IV Rank (< 30) ahead of breakdown or tail hedge',
    structuralEdge:
      'Defined-risk convex downside hedge that accelerates as Delta approaches -1.00 and volatility expands during selloffs.',
    entryRules: [
      'Buy 0.50–0.65 Delta put at 30–60 DTE.',
      'Avoid chasing puts after IV has already spiked during a panic selloff.',
      'Align entry with breakdown below key support or 50 EMA.',
    ],
    exitRules: [
      'Take Profit: Monetize into sharp flush/IV spikes (+60% to +120% ROI).',
      'Stop Loss: Cut at -40% premium loss if breakdown fails and price reclaims VWAP.',
      'Time Stop: Do not hold inside 14 DTE.',
    ],
  },
  'call-ratio-backspread': {
    id: 'call-ratio-backspread',
    name: 'Call Ratio Backspread (1x2)',
    category: 'Directional / Debit',
    bias: 'Volatile',
    idealIvRegime: 'Low IV (< 25) expecting an explosive upside breakout with downside cushion',
    structuralEdge:
      'Sells 1 ITM/ATM Call and buys 2 OTM Calls (often for near-zero debit or small credit). Keeps downside risk tiny/zero while unlocking uncapped upside convexity.',
    entryRules: [
      'Sell 1 ~0.60 Delta Call and buy 2 ~0.35 Delta Calls at 45–60 DTE.',
      'Aim for a small net credit or tiny debit so a sharp drop results in zero loss.',
      'Beware the "valley of death" centered directly at the long call strike.',
    ],
    exitRules: [
      'Take Profit: Exit promptly on a runaway breakout past the upper breakeven.',
      'Stop Loss: Close early if spot stagnates near the 2x long strike past 21 DTE.',
      'Time Stop: Never hold inside 14 DTE if sitting in the loss valley.',
    ],
  },
  'long-straddle': {
    id: 'long-straddle',
    name: 'Long Straddle',
    category: 'Volatility / Neutral',
    bias: 'Volatile',
    idealIvRegime: 'Very Low IV Rank (< 20) before an underpriced macro/earnings catalyst',
    structuralEdge:
      'Buys both the ATM call and ATM put. Requires the stock to move further than the market-implied expected move before expiration or IV to expand sharply.',
    entryRules: [
      'Only enter when IV30 is cheap relative to HV20 or prior pre-catalyst levels.',
      'Select ATM strikes with balanced net Delta (~0.00) and 21–45 DTE.',
      'Calculate exact total debit as % of spot — avoid if breakeven exceeds 1.2x historical catalyst move.',
    ],
    exitRules: [
      'Take Profit: Exit promptly on a sharp directional impulse or IV spike (+25% to +50% ROI).',
      'Stop Loss: Cut if post-catalyst IV crushes or if 35% of debit is lost to stagnation.',
      'Time Stop: Never hold through the final 10 days of exponential theta decay.',
    ],
  },
  'long-strangle': {
    id: 'long-strangle',
    name: 'Long Strangle',
    category: 'Volatility / Neutral',
    bias: 'Volatile',
    idealIvRegime: 'Compressed IV Rank (< 20) anticipating a large outsized move',
    structuralEdge:
      'Buys an OTM Call and OTM Put for significantly less capital than a straddle, trading wider breakevens for higher ROI leverage on tail moves.',
    entryRules: [
      'Buy ~0.25–0.30 Delta Call and ~-0.25 to -0.30 Delta Put at 30–45 DTE.',
      'Verify IV30 is near 52-week lows.',
      'Confirm an upcoming volatility regime shift or technical squeeze (Bollinger compression).',
    ],
    exitRules: [
      'Take Profit: Monetize on rapid expansion (+40% to +80% ROI).',
      'Stop Loss: Cut at -40% of total debit if realized volatility fails to materialize.',
      'Time Stop: Close before 14 DTE.',
    ],
  },
  'reverse-iron-condor': {
    id: 'reverse-iron-condor',
    name: 'Reverse Iron Condor',
    category: 'Volatility / Neutral',
    bias: 'Volatile',
    idealIvRegime: 'Low IV (< 25) ahead of binary breakout with capped cost',
    structuralEdge:
      'Buys an OTM Bull Call Spread and OTM Bear Put Spread simultaneously. Caps both cost and max profit while profiting if spot breaks outside either short wing.',
    entryRules: [
      'Buy ~0.40 Delta Call/Put and sell ~0.20 Delta wings at 21–45 DTE.',
      'Keep net debit ≤ 45% of wing width.',
      'Deploy ahead of macro announcements or technical range breakouts.',
    ],
    exitRules: [
      'Take Profit: Close at 60%–75% of max spread value once one wing goes ITM.',
      'Stop Loss: Exit if spot remains pinned in the middle past 14 DTE.',
      'Time Stop: Close by 10 DTE.',
    ],
  },
  'calendar-spread': {
    id: 'calendar-spread',
    name: 'Calendar Time Spread',
    category: 'Term Structure',
    bias: 'Neutral',
    idealIvRegime: 'Low Front-Month IV with upward-sloping contango term structure',
    structuralEdge:
      'Sells a near-term option and buys a longer-dated option at the same strike. Exploits faster near-term theta decay and benefits if back-month IV expands.',
    entryRules: [
      'Sell 14–21 DTE ATM option and buy 45–60 DTE option at the same strike.',
      'Verify front-month IV is not inverted steeply above back-month IV.',
      'Best deployed on low-beta stocks or index pins.',
    ],
    exitRules: [
      'Take Profit: Close at 25%–35% return on debit paid as front leg decays.',
      'Stop Loss: Exit if underlying moves beyond ±1σ expected move before front expiration.',
      'Time Stop: Close before front expiration week to avoid assignment/gamma volatility.',
    ],
  },
  'double-diagonal': {
    id: 'double-diagonal',
    name: 'Double Diagonal',
    category: 'Term Structure',
    bias: 'Neutral',
    idealIvRegime: 'Low-to-moderate IV with contango term structure',
    structuralEdge:
      'Sells a near-term OTM Strangle (14–30 DTE) and buys a wider longer-dated Strangle (60–90 DTE). Widens the profit tent compared to a single calendar while harvesting front-month decay.',
    entryRules: [
      'Sell ~0.25 Delta front-month Call/Put and buy ~0.20 Delta back-month Call/Put.',
      'Ensure net debit is smaller than the distance between strikes.',
      'Check that back-month IV is not overpriced vs front-month.',
    ],
    exitRules: [
      'Take Profit: Close at +20% to +35% ROI as front cycle decays.',
      'Stop Loss: Exit if spot breaches either front short strike.',
      'Time Stop: Close or roll front cycle 5–7 days before front expiration.',
    ],
  },
  'risk-reversal': {
    id: 'risk-reversal',
    name: 'Bullish Risk Reversal',
    category: 'Term Structure',
    bias: 'Bullish',
    idealIvRegime: 'Steep negative put skew allowing cheap/credit upside call financing',
    structuralEdge:
      'Sells an OTM Put to finance an OTM Call for near-zero cost. Mimics leveraged upside participation above the call strike with flat deadzone in the middle and full equity risk below the put strike.',
    entryRules: [
      'Sell ~0.25 Delta OTM Put and buy ~0.25–0.30 Delta OTM Call at 45–60 DTE.',
      'Only deploy on assets you are comfortable owning at the short put strike.',
      'Prefer net credit or near-zero cost basis.',
    ],
    exitRules: [
      'Take Profit: Trail stop or close at target resistance.',
      'Stop Loss: Exit or hedge the short put if key support breaks decisively.',
      'Time Stop: Manage short put before 21 DTE if tested.',
    ],
  },
  custom: {
    id: 'custom',
    name: 'Custom Multi-Leg Structure',
    category: 'Volatility / Neutral',
    bias: 'Neutral',
    idealIvRegime: 'Tailored to custom leg composition',
    structuralEdge:
      'User-defined multi-leg structure. Inspect the live payoff curve, Greeks, and automated failure-mode diagnostics below before committing capital.',
    entryRules: [
      'Verify bid-ask liquidity across every leg before sending a single net-limit order.',
      'Check net Vega and net Theta alignment with your volatility thesis.',
    ],
    exitRules: [
      'Define both a price invalidation trigger and a DTE time stop prior to entry.',
    ],
  },
};

function nearestContract(contracts: OptionContract[], targetStrike: number): OptionContract {
  let best = contracts[0];
  let bestDist = Infinity;
  for (const c of contracts) {
    const d = Math.abs(c.strike - targetStrike);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

function nearestByDelta(contracts: OptionContract[], absDeltaTarget: number): OptionContract {
  let best = contracts[0];
  let bestDist = Infinity;
  for (const c of contracts) {
    const d = Math.abs(Math.abs(c.delta) - absDeltaTarget);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

export function buildPresetLegs(
  presetId: StrategyPresetId,
  quote: StockQuote,
  expirations: ExpirationCycle[]
): StrategyLeg[] {
  if (!expirations.length) return [];
  const frontCycle = expirations.find((e) => e.dte >= 12) ?? expirations[0];
  const primaryCycle =
    expirations.find((e) => e.dte >= 25 && e.dte <= 50) ??
    expirations[Math.min(2, expirations.length - 1)];
  const backCycle =
    expirations.find((e) => e.dte >= 55 && e.dte <= 95) ??
    expirations[Math.min(4, expirations.length - 1)] ??
    primaryCycle;
  const leapCycle =
    expirations.find((e) => e.dte >= 150) ??
    expirations[expirations.length - 1];

  const calls = primaryCycle.calls;
  const puts = primaryCycle.puts;
  const step = calls.length > 1 ? Math.abs(calls[1].strike - calls[0].strike) : 5;

  const toLeg = (
    c: OptionContract,
    action: 'buy' | 'sell',
    qty = 1,
    idx = 0
  ): StrategyLeg => ({
    id: `${c.occSymbol}-${action}-${idx}`,
    action,
    type: c.type,
    strike: c.strike,
    expiration: c.expiration,
    dte: c.dte,
    qty,
    price: c.mid,
    iv: c.iv,
    delta: c.delta,
    gamma: c.gamma,
    theta: c.theta,
    vega: c.vega,
  });

  switch (presetId) {
    case 'poor-mans-covered-call': {
      let leapCall = nearestByDelta(leapCycle.calls, 0.80);
      let shortCall = nearestByDelta(primaryCycle.calls, 0.30);
      if (shortCall.strike <= leapCall.strike) {
        shortCall = nearestContract(primaryCycle.calls, quote.price + step);
      }
      // Enforce Diagonal Overpayment Guard: Strike Width > Net Debit
      let guard = 0;
      while (
        shortCall.strike - leapCall.strike <= Math.max(0.01, leapCall.mid - shortCall.mid) &&
        guard < 5
      ) {
        const deeperLeap = leapCycle.calls.filter((c) => c.strike < leapCall.strike).pop();
        if (deeperLeap) {
          leapCall = deeperLeap;
        } else {
          const higherShort = primaryCycle.calls.find((c) => c.strike > shortCall.strike);
          if (!higherShort) break;
          shortCall = higherShort;
        }
        guard++;
      }
      return [toLeg(leapCall, 'buy', 1, 1), toLeg(shortCall, 'sell', 1, 2)];
    }
    case 'poor-mans-covered-put': {
      let leapPut = nearestByDelta(leapCycle.puts, 0.80);
      let shortPut = nearestByDelta(primaryCycle.puts, 0.30);
      if (shortPut.strike >= leapPut.strike) {
        shortPut = nearestContract(primaryCycle.puts, quote.price - step);
      }
      // Enforce Diagonal Overpayment Guard: Strike Width > Net Debit
      let guard = 0;
      while (
        leapPut.strike - shortPut.strike <= Math.max(0.01, leapPut.mid - shortPut.mid) &&
        guard < 5
      ) {
        const deeperLeap = leapCycle.puts.find((c) => c.strike > leapPut.strike);
        if (deeperLeap) {
          leapPut = deeperLeap;
        } else {
          const lowerShort = primaryCycle.puts.filter((c) => c.strike < shortPut.strike).pop();
          if (!lowerShort) break;
          shortPut = lowerShort;
        }
        guard++;
      }
      return [toLeg(leapPut, 'buy', 1, 1), toLeg(shortPut, 'sell', 1, 2)];
    }
    case 'bull-put-credit': {
      const shortPut = nearestByDelta(puts, 0.28);
      const longPut = nearestContract(puts, shortPut.strike - step * 2);
      return [toLeg(shortPut, 'sell', 1, 1), toLeg(longPut, 'buy', 1, 2)];
    }
    case 'bear-call-credit': {
      const shortCall = nearestByDelta(calls, 0.28);
      const longCall = nearestContract(calls, shortCall.strike + step * 2);
      return [toLeg(shortCall, 'sell', 1, 1), toLeg(longCall, 'buy', 1, 2)];
    }
    case 'cash-secured-put': {
      const shortPut = nearestByDelta(puts, 0.28);
      return [toLeg(shortPut, 'sell', 1, 1)];
    }
    case 'jade-lizard': {
      const shortPut = nearestByDelta(puts, 0.25);
      const shortCall = nearestByDelta(calls, 0.28);
      const longCall = nearestContract(calls, shortCall.strike + step);
      return [
        toLeg(shortPut, 'sell', 1, 1),
        toLeg(shortCall, 'sell', 1, 2),
        toLeg(longCall, 'buy', 1, 3),
      ];
    }
    case 'short-strangle': {
      const shortPut = nearestByDelta(puts, 0.18);
      const shortCall = nearestByDelta(calls, 0.18);
      return [toLeg(shortPut, 'sell', 1, 1), toLeg(shortCall, 'sell', 1, 2)];
    }
    case 'iron-condor': {
      const shortPut = nearestByDelta(puts, 0.20);
      const longPut = nearestContract(puts, shortPut.strike - step * 2);
      const shortCall = nearestByDelta(calls, 0.20);
      const longCall = nearestContract(calls, shortCall.strike + step * 2);
      return [
        toLeg(longPut, 'buy', 1, 1),
        toLeg(shortPut, 'sell', 1, 2),
        toLeg(shortCall, 'sell', 1, 3),
        toLeg(longCall, 'buy', 1, 4),
      ];
    }
    case 'iron-butterfly': {
      const atmCall = nearestContract(calls, quote.price);
      const atmPut = nearestContract(puts, atmCall.strike);
      const longPut = nearestContract(puts, atmCall.strike - step * 3);
      const longCall = nearestContract(calls, atmCall.strike + step * 3);
      return [
        toLeg(longPut, 'buy', 1, 1),
        toLeg(atmPut, 'sell', 1, 2),
        toLeg(atmCall, 'sell', 1, 3),
        toLeg(longCall, 'buy', 1, 4),
      ];
    }
    case 'long-call-butterfly': {
      const center = nearestContract(calls, quote.price);
      const lower = nearestContract(calls, center.strike - step * 2);
      const upper = nearestContract(calls, center.strike + step * 2);
      return [
        toLeg(lower, 'buy', 1, 1),
        toLeg(center, 'sell', 2, 2),
        toLeg(upper, 'buy', 1, 3),
      ];
    }
    case 'broken-wing-butterfly': {
      const upperPut = nearestContract(puts, quote.price);
      const midShortPut = nearestContract(puts, upperPut.strike - step * 2);
      const lowerBrokenPut = nearestContract(puts, upperPut.strike - step * 6);
      return [
        toLeg(lowerBrokenPut, 'buy', 1, 1),
        toLeg(midShortPut, 'sell', 2, 2),
        toLeg(upperPut, 'buy', 1, 3),
      ];
    }
    case 'bull-call-debit': {
      const longCall = nearestByDelta(calls, 0.62);
      const shortCall = nearestByDelta(calls, 0.34);
      const safeShort =
        shortCall.strike <= longCall.strike
          ? nearestContract(calls, longCall.strike + step * 2)
          : shortCall;
      return [toLeg(longCall, 'buy', 1, 1), toLeg(safeShort, 'sell', 1, 2)];
    }
    case 'bear-put-debit': {
      const longPut = nearestByDelta(puts, 0.62);
      const shortPut = nearestByDelta(puts, 0.34);
      const safeShort =
        shortPut.strike >= longPut.strike
          ? nearestContract(puts, longPut.strike - step * 2)
          : shortPut;
      return [toLeg(longPut, 'buy', 1, 1), toLeg(safeShort, 'sell', 1, 2)];
    }
    case 'long-call': {
      const longCall = nearestByDelta(calls, 0.60);
      return [toLeg(longCall, 'buy', 1, 1)];
    }
    case 'long-put': {
      const longPut = nearestByDelta(puts, 0.60);
      return [toLeg(longPut, 'buy', 1, 1)];
    }
    case 'call-ratio-backspread': {
      const shortCall = nearestByDelta(calls, 0.60);
      const longCall = nearestContract(calls, shortCall.strike + step * 2);
      return [toLeg(shortCall, 'sell', 1, 1), toLeg(longCall, 'buy', 2, 2)];
    }
    case 'long-straddle': {
      const atmCall = nearestContract(calls, quote.price);
      const atmPut = nearestContract(puts, atmCall.strike);
      return [toLeg(atmCall, 'buy', 1, 1), toLeg(atmPut, 'buy', 1, 2)];
    }
    case 'long-strangle': {
      const otmPut = nearestByDelta(puts, 0.25);
      const otmCall = nearestByDelta(calls, 0.25);
      return [toLeg(otmPut, 'buy', 1, 1), toLeg(otmCall, 'buy', 1, 2)];
    }
    case 'reverse-iron-condor': {
      const longPut = nearestByDelta(puts, 0.40);
      const shortPut = nearestContract(puts, longPut.strike - step * 2);
      const longCall = nearestByDelta(calls, 0.40);
      const shortCall = nearestContract(calls, longCall.strike + step * 2);
      return [
        toLeg(shortPut, 'sell', 1, 1),
        toLeg(longPut, 'buy', 1, 2),
        toLeg(longCall, 'buy', 1, 3),
        toLeg(shortCall, 'sell', 1, 4),
      ];
    }
    case 'calendar-spread': {
      const frontAtm = nearestContract(frontCycle.calls, quote.price);
      const backAtm = nearestContract(backCycle.calls, frontAtm.strike);
      return [toLeg(frontAtm, 'sell', 1, 1), toLeg(backAtm, 'buy', 1, 2)];
    }
    case 'double-diagonal': {
      const shortPut = nearestByDelta(frontCycle.puts, 0.25);
      const shortCall = nearestByDelta(frontCycle.calls, 0.25);
      const longPut = nearestContract(backCycle.puts, shortPut.strike - step);
      const longCall = nearestContract(backCycle.calls, shortCall.strike + step);
      return [
        toLeg(longPut, 'buy', 1, 1),
        toLeg(shortPut, 'sell', 1, 2),
        toLeg(shortCall, 'sell', 1, 3),
        toLeg(longCall, 'buy', 1, 4),
      ];
    }
    case 'risk-reversal': {
      const shortPut = nearestByDelta(puts, 0.25);
      const longCall = nearestByDelta(calls, 0.28);
      return [toLeg(shortPut, 'sell', 1, 1), toLeg(longCall, 'buy', 1, 2)];
    }
    default: {
      const atmCall = nearestContract(calls, quote.price);
      return [toLeg(atmCall, 'buy', 1, 1)];
    }
  }
}

export function evaluateStrategy(
  legs: StrategyLeg[],
  quote: StockQuote,
  daysElapsed = 0,
  ivShiftPct = 0
): StrategyEvaluation {
  const spot = quote.price;
  const r = 0.0425;
  const q = quote.dividendYield || 0;

  if (legs.length === 0) {
    return {
      netCashflowPerShare: 0,
      netCashflowTotal: 0,
      minInvestment: 0,
      investmentType: 'Net Debit',
      maxRoiPct: 0,
      maxProfit: 0,
      maxLoss: 0,
      breakevens: [],
      pop: 0,
      expectedValue: 0,
      riskRewardRatio: null,
      netDelta: 0,
      netGamma: 0,
      netTheta: 0,
      netVega: 0,
      curvePoints: [],
      lossZones: [],
      failureModes: [],
    };
  }

  let netCashflowPerShare = 0;
  let netDelta = 0;
  let netGamma = 0;
  let netTheta = 0;
  let netVega = 0;

  for (const leg of legs) {
    const sign = leg.action === 'sell' ? 1 : -1;
    netCashflowPerShare += sign * leg.price * leg.qty;
    netDelta += -sign * leg.delta * leg.qty * 100;
    netGamma += -sign * leg.gamma * leg.qty * 100;
    netTheta += -sign * leg.theta * leg.qty * 100;
    netVega += -sign * leg.vega * leg.qty * 100;
  }

  const netCashflowTotal = netCashflowPerShare * 100;
  const minDte = Math.min(...legs.map((l) => l.dte));
  const avgIv = legs.reduce((acc, l) => acc + l.iv, 0) / legs.length;

  const strikes = legs.map((l) => l.strike);
  const minStrike = Math.min(...strikes, spot);
  const maxStrike = Math.max(...strikes, spot);
  const lowerBound = Math.max(0.5, Math.min(spot * 0.65, minStrike * 0.82));
  const upperBound = Math.max(spot * 1.35, maxStrike * 1.18);

  const priceSet = new Set<number>();
  const steps = 128;
  for (let i = 0; i <= steps; i++) {
    priceSet.add(Number((lowerBound + ((upperBound - lowerBound) * i) / steps).toFixed(2)));
  }
  for (const k of strikes) {
    priceSet.add(Number(k.toFixed(2)));
  }
  priceSet.add(Number(spot.toFixed(2)));

  const prices = Array.from(priceSet).sort((a, b) => a - b);

  const expPnlAt = (S: number): number => {
    let val = netCashflowPerShare;
    for (const leg of legs) {
      const mult = (leg.action === 'buy' ? 1 : -1) * leg.qty;
      const remainingDteAtFirstExp = Math.max(0, leg.dte - minDte);
      if (remainingDteAtFirstExp <= 0.01) {
        const intrinsic =
          leg.type === 'call' ? Math.max(0, S - leg.strike) : Math.max(0, leg.strike - S);
        val += mult * intrinsic;
      } else {
        const theo = blackScholes(
          S,
          leg.strike,
          remainingDteAtFirstExp / 365,
          r,
          q,
          Math.max(0.05, leg.iv * (1 + ivShiftPct / 100)),
          leg.type
        ).price;
        val += mult * theo;
      }
    }
    return val * 100;
  };

  const theoPnlAt = (S: number, elapsedDays: number): number => {
    let val = netCashflowPerShare;
    for (const leg of legs) {
      const mult = (leg.action === 'buy' ? 1 : -1) * leg.qty;
      const remDte = Math.max(0, leg.dte - elapsedDays);
      const theo = blackScholes(
        S,
        leg.strike,
        remDte / 365,
        r,
        q,
        Math.max(0.05, leg.iv * (1 + ivShiftPct / 100)),
        leg.type
      ).price;
      val += mult * theo;
    }
    return val * 100;
  };

  const sigmaEff = Math.max(0.08, avgIv);
  const T = Math.max(1, minDte) / 365;
  const mu = (r - q - 0.5 * sigmaEff * sigmaEff) * T;
  const sd = sigmaEff * Math.sqrt(T);

  const lognormalDensity = (S: number): number => {
    if (S <= 0) return 0;
    const z = (Math.log(S / spot) - mu) / sd;
    return normPDF(z) / (S * sd);
  };

  const curvePoints = prices.map((price) => ({
    price,
    expPnl: Number(expPnlAt(price).toFixed(2)),
    tZeroPnl: Number(theoPnlAt(price, daysElapsed).toFixed(2)),
    tMidPnl: Number(theoPnlAt(price, Math.min(minDte * 0.5, minDte)).toFixed(2)),
    density: lognormalDensity(price),
  }));

  const netCallQty = legs
    .filter((l) => l.type === 'call')
    .reduce((acc, l) => acc + (l.action === 'buy' ? 1 : -1) * l.qty, 0);
  const netPutQty = legs
    .filter((l) => l.type === 'put')
    .reduce((acc, l) => acc + (l.action === 'buy' ? 1 : -1) * l.qty, 0);
  const hasLongCalendarTail = legs.some((l) => l.dte > minDte);

  const expValues = curvePoints.map((p) => p.expPnl);
  const finiteMaxProfit = Math.max(...expValues);
  const zeroSpotPnl = expPnlAt(0.01);
  const finiteMaxLoss = Math.min(...expValues, netPutQty < 0 ? zeroSpotPnl : Infinity);

  const maxProfit = netCallQty > 0 && !hasLongCalendarTail ? null : finiteMaxProfit;
  const maxLoss = netCallQty < 0 && !hasLongCalendarTail ? null : finiteMaxLoss;

  let minInvestment = 0;
  let investmentType: StrategyEvaluation['investmentType'] = 'Net Debit';

  if (netCallQty < 0 && !hasLongCalendarTail) {
    // Uncovered short call (e.g. Short Strangle): Reg-T margin estimate
    minInvestment = Math.max(100, Math.round(spot * 100 * 0.2 + Math.max(0, netCashflowTotal)));
    investmentType = 'Margin Req (Est.)';
  } else if (netPutQty < 0 && !hasLongCalendarTail) {
    if (legs.length === 1 && legs[0].action === 'sell' && legs[0].type === 'put') {
      minInvestment = Math.max(50, Math.round(legs[0].strike * 100 - netCashflowTotal));
      investmentType = 'Cash-Secured';
    } else {
      minInvestment = Math.max(100, Math.round(spot * 100 * 0.2 + Math.max(0, netCashflowTotal)));
      investmentType = 'Margin Req (Est.)';
    }
  } else if (netCashflowTotal < 0) {
    minInvestment = Math.max(1, Math.round(Math.max(Math.abs(netCashflowTotal), Math.abs(finiteMaxLoss))));
    investmentType = 'Net Debit';
  } else {
    minInvestment = Math.max(10, Math.round(Math.abs(finiteMaxLoss)));
    investmentType = 'Spread Collateral';
  }

  const maxRoiPct =
    maxProfit !== null && minInvestment > 0
      ? Number(((maxProfit / minInvestment) * 100).toFixed(1))
      : null;

  const breakevens: number[] = [];
  for (let i = 1; i < curvePoints.length; i++) {
    const p1 = curvePoints[i - 1];
    const p2 = curvePoints[i];
    if (p1.expPnl === 0) {
      breakevens.push(p1.price);
    } else if ((p1.expPnl < 0 && p2.expPnl > 0) || (p1.expPnl > 0 && p2.expPnl < 0)) {
      const frac = Math.abs(p1.expPnl) / (Math.abs(p1.expPnl) + Math.abs(p2.expPnl));
      const be = p1.price + frac * (p2.price - p1.price);
      breakevens.push(Number(be.toFixed(2)));
    }
  }
  const uniqueBreakevens = breakevens.filter(
    (v, i, arr) => i === 0 || Math.abs(v - arr[i - 1]) > 0.15
  );

  let popWeight = 0;
  let totalWeight = 0;
  let evSum = 0;
  for (let i = 1; i < curvePoints.length; i++) {
    const prev = curvePoints[i - 1];
    const curr = curvePoints[i];
    const dx = curr.price - prev.price;
    const avgDens = 0.5 * (prev.density + curr.density);
    const avgPnl = 0.5 * (prev.expPnl + curr.expPnl);
    const w = avgDens * dx;
    totalWeight += w;
    if (avgPnl > 0) {
      popWeight += w;
    }
    evSum += w * avgPnl;
  }

  const lowerTailCDF = normCDF((Math.log(lowerBound / spot) - mu) / sd);
  const upperTailCDF = 1 - normCDF((Math.log(upperBound / spot) - mu) / sd);
  if (curvePoints[0].expPnl > 0) popWeight += lowerTailCDF;
  if (curvePoints[curvePoints.length - 1].expPnl > 0) popWeight += upperTailCDF;
  totalWeight += lowerTailCDF + upperTailCDF;

  const pop = totalWeight > 0 ? Math.min(99.9, Math.max(0.1, (popWeight / totalWeight) * 100)) : 50;
  const expectedValue = totalWeight > 0 ? evSum / totalWeight : 0;

  const riskRewardRatio =
    maxProfit !== null && maxLoss !== null && maxLoss < -0.01
      ? Number((maxProfit / Math.abs(maxLoss)).toFixed(2))
      : null;

  const lossZones: StrategyEvaluation['lossZones'] = [];
  let inLoss = false;
  let zoneStart = lowerBound;
  for (let i = 0; i < curvePoints.length; i++) {
    const pt = curvePoints[i];
    if (pt.expPnl < -0.5 && !inLoss) {
      inLoss = true;
      zoneStart = pt.price;
    } else if ((pt.expPnl >= -0.5 || i === curvePoints.length - 1) && inLoss) {
      const zoneEnd = pt.price;
      const isRightSide = zoneStart > spot * 0.99;
      const isUncapped =
        (isRightSide && maxLoss === null) ||
        (!isRightSide && Math.abs(finiteMaxLoss) > spot * 25);
      lossZones.push({
        fromPrice: zoneStart,
        toPrice: zoneEnd,
        label: isRightSide
          ? maxLoss === null
            ? 'Uncapped Upside Loss'
            : 'Upside Breach Loss'
          : zoneEnd < spot * 0.98
            ? 'Downside Breach Loss'
            : 'Stagnation / Valley Loss',
        severity: isUncapped ? 'catastrophic' : Math.abs(finiteMaxLoss) > 600 ? 'moderate' : 'bounded',
      });
      inLoss = false;
    }
  }

  const failureModes = diagnoseFailureModes(
    legs,
    quote,
    netCashflowTotal,
    netTheta,
    netVega,
    maxLoss,
    uniqueBreakevens,
    curvePoints
  );

  return {
    netCashflowPerShare: Number(netCashflowPerShare.toFixed(2)),
    netCashflowTotal: Number(netCashflowTotal.toFixed(2)),
    minInvestment,
    investmentType,
    maxRoiPct,
    maxProfit: maxProfit !== null ? Number(maxProfit.toFixed(2)) : null,
    maxLoss: maxLoss !== null ? Number(maxLoss.toFixed(2)) : null,
    breakevens: uniqueBreakevens,
    pop: Number(pop.toFixed(1)),
    expectedValue: Number(expectedValue.toFixed(2)),
    riskRewardRatio,
    netDelta: Number(netDelta.toFixed(1)),
    netGamma: Number(netGamma.toFixed(2)),
    netTheta: Number(netTheta.toFixed(2)),
    netVega: Number(netVega.toFixed(2)),
    curvePoints,
    lossZones,
    failureModes,
  };
}

export const ALL_STRATEGY_IDS: StrategyPresetId[] = [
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

export function buildAllStrategySummaries(
  quote: StockQuote,
  expirations: ExpirationCycle[]
): StrategyComparisonRow[] {
  if (!expirations.length) return [];
  return ALL_STRATEGY_IDS.map((id) => {
    const legs = buildPresetLegs(id, quote, expirations);
    const ev = evaluateStrategy(legs, quote);
    const audit = evaluateProbabilityChecklist(legs, quote, ev, id);
    const meta = STRATEGY_TEMPLATES[id];
    return {
      id,
      name: meta.name,
      category: meta.category,
      bias: meta.bias,
      minInvestment: ev.minInvestment,
      investmentType: ev.investmentType,
      maxProfit: ev.maxProfit,
      maxLoss: ev.maxLoss,
      maxRoiPct: ev.maxRoiPct,
      riskRewardRatio: ev.riskRewardRatio,
      pop: ev.pop,
      netTheta: ev.netTheta,
      legsCount: legs.length,
      auditVerdict: audit.verdict,
      auditPassed: audit.passedCount,
    };
  });
}

function diagnoseFailureModes(
  legs: StrategyLeg[],
  quote: StockQuote,
  netCashflowTotal: number,
  netTheta: number,
  netVega: number,
  maxLoss: number | null,
  breakevens: number[],
  curvePoints: StrategyEvaluation['curvePoints']
): FailureMode[] {
  const modes: FailureMode[] = [];
  const shortLegs = legs.filter((l) => l.action === 'sell');
  const longLegs = legs.filter((l) => l.action === 'buy');
  const minDte = Math.min(...legs.map((l) => l.dte));
  const maxDte = Math.max(...legs.map((l) => l.dte));
  const hasTimeSpread = maxDte > minDte;
  const hasDifferentStrikes = new Set(legs.map((l) => l.strike)).size > 1;
  const isDiagonal = hasTimeSpread && hasDifferentStrikes;

  // 0. Diagonal / PMCC Overpayment & Upside Cap Trap
  if (isDiagonal && longLegs.length === 1 && shortLegs.length === 1) {
    const lLeg = longLegs[0];
    const sLeg = shortLegs[0];
    const strikeWidthDollars = Math.abs(sLeg.strike - lLeg.strike) * 100;
    const netDebit = -netCashflowTotal;
    const tailEndPnl =
      lLeg.type === 'call'
        ? curvePoints[curvePoints.length - 1]?.expPnl ?? 0
        : curvePoints[0]?.expPnl ?? 0;

    if (netDebit > strikeWidthDollars || tailEndPnl < 0) {
      modes.push({
        id: 'pmcc-overpay-trap',
        title: 'Diagonal Overpayment Trap (Loss on Extreme Rally)',
        severity: 'catastrophic',
        triggerCondition: `Net Debit ($${netDebit.toFixed(0)}) exceeds Strike Width ($${strikeWidthDollars.toFixed(0)})`,
        mechanism:
          'Because you paid more for the diagonal than the distance between the LEAP strike and short strike, a massive rally through the short strike actually forces an upside loss instead of a capped profit.',
        mitigation:
          'Choose a deeper ITM LEAP (lower extrinsic cost) or sell a higher OTM short strike so Strike Width strictly exceeds Net Debit.',
      });
    } else {
      modes.push({
        id: 'diagonal-downside-leverage',
        title: 'LEAP Delta Drawdown & Short-Leg Cap',
        severity: 'moderate',
        triggerCondition: `${quote.symbol} breaks below $${lLeg.strike.toFixed(2)} or surges past $${sLeg.strike.toFixed(2)}`,
        mechanism:
          'Unlike stock, the LEAP carries finite duration and high positive Vega. A sustained selloff accelerates losses at ~0.80x equity speed while an IV drop erodes remaining LEAP extrinsic value.',
        mitigation:
          'Roll the short strike down cautiously without violating Net Debit < Width, and set a hard underlying stop on the LEAP.',
      });
    }
  }

  // 1. Uncapped upside risk
  if (maxLoss === null) {
    modes.push({
      id: 'uncapped-upside',
      title: 'Uncapped Upside Short-Call Squeeze',
      severity: 'catastrophic',
      triggerCondition: `Spot rallies aggressively above ${breakevens[breakevens.length - 1] ? `$${breakevens[breakevens.length - 1].toFixed(2)}` : 'short call strike'}`,
      mechanism:
        'Net short call contracts exceed long call coverage. Losses accelerate quadratically as Delta approaches -1.00 per uncovered contract with zero theoretical ceiling.',
      mitigation:
        'Buy a protective OTM call wing to cap tail loss or place an automated underlying stop order before breakeven.',
    });
  }

  // 2. Naked short put gap risk
  const netShortPutQty = legs
    .filter((l) => l.type === 'put')
    .reduce((acc, l) => acc + (l.action === 'sell' ? 1 : -1) * l.qty, 0);
  if (netShortPutQty > 0) {
    const lowestShortPut = Math.min(
      ...shortLegs.filter((l) => l.type === 'put').map((l) => l.strike)
    );
    modes.push({
      id: 'naked-put-tail',
      title: 'Downside Gap & Margin Expansion',
      severity: 'catastrophic',
      triggerCondition: `Overnight gap or selloff below $${lowestShortPut.toFixed(2)}`,
      mechanism:
        'Uncovered short put exposure forces capital losses down toward zero while surging implied volatility inflates the mark-to-market cost to close before expiration.',
      mitigation:
        'Add a lower-strike protective long put or size strictly to cash-secured collateral.',
    });
  }

  // 3. Defined spread directional breach & gamma acceleration
  if (shortLegs.length > 0 && maxLoss !== null && !hasTimeSpread) {
    const shortStrikes = shortLegs.map((l) => `$${l.strike.toFixed(2)}`).join(' / ');
    modes.push({
      id: 'directional-breach',
      title: 'Short-Strike Breach & Gamma Acceleration',
      severity: 'bounded',
      triggerCondition: `Underlying breaches ${shortStrikes} (Breakeven: ${breakevens.map((b) => `$${b.toFixed(2)}`).join(' / ') || 'N/A'})`,
      mechanism:
        'Once price crosses a short strike inside 14 DTE, Gamma spikes and turns a slow-moving spread rapidly toward 100% of defined max loss, erasing weeks of theta carry in 1–2 sessions.',
      mitigation:
        'Enforce a mechanical stop at 1.5x–2.0x credit received or roll/close at 21 DTE.',
    });
  }

  // 4. Volatility risk (Short Vega vs Long Vega)
  if (netVega < -1.5) {
    modes.push({
      id: 'vega-spike',
      title: 'Implied Volatility Spike Drawdown',
      severity: 'moderate',
      triggerCondition: `IV rises +5% to +15% (Net Vega: ${netVega.toFixed(2)} / 1% IV)`,
      mechanism:
        `Even if ${quote.symbol} does not cross your breakeven yet, a sharp jump in implied volatility immediately creates unrealized mark-to-market losses of ~$${Math.abs(netVega * 5).toFixed(0)} per 5-point IV spike.`,
      mitigation:
        'Avoid holding short-vega structures through unscheduled macro announcements or earnings unless explicitly priced in.',
    });
  } else if (netVega > 1.5) {
    modes.push({
      id: 'iv-crush',
      title: 'Post-Catalyst IV Crush & Theta Bleed',
      severity: 'moderate',
      triggerCondition: `IV drops -10% or stock stalls (Net Theta: ${netTheta.toFixed(2)}/day)`,
      mechanism:
        `Long-vega structures bleed ~$${Math.abs(netTheta).toFixed(0)}/day from time decay (or lose LEAP extrinsic value on IV drops). If implied volatility contracts without a favorable directional move, unrealized losses compound quickly.`,
      mitigation:
        'Enter when IV Rank is low (< 30) and close promptly if the volatility or price catalyst stalls.',
    });
  }

  // 5. Pin Risk & Ex-Dividend Assignment Risk
  if (shortLegs.length > 0) {
    modes.push({
      id: 'pin-risk',
      title: 'Expiration Pin Risk & After-Hours Assignment',
      severity: 'moderate',
      triggerCondition: `Price hovers within ±0.5% of short strike on expiration Friday`,
      mechanism:
        'If the stock settles right on a short strike at 4:00 PM ET, after-hours movement up to 5:30 PM ET can trigger unexpected share assignment over the weekend after protective wings expire.',
      mitigation:
        'Never hold short-strike spreads into the final 2 hours of expiration day; close or roll early.',
    });
  }

  // 6. Calendar / Double-Diagonal wings
  if (hasTimeSpread && !isDiagonal) {
    modes.push({
      id: 'calendar-wings',
      title: 'Large Trend Move Breaks Tent Peak',
      severity: 'bounded',
      triggerCondition: `${quote.symbol} moves outside ${breakevens.map((b) => `$${b.toFixed(2)}`).join(' – ') || '±1σ expected range'}`,
      mechanism:
        'A strong directional trend pushes the underlying away from the center strike, collapsing the time-value advantage of the long back-month leg while flattening front-month extrinsic decay.',
      mitigation:
        'Close the spread if spot breaches the 1σ expected move before front expiration.',
    });
  }

  return modes.slice(0, 4);
}

export function evaluateProbabilityChecklist(
  legs: StrategyLeg[],
  quote: StockQuote,
  evaluation: StrategyEvaluation,
  activePreset: StrategyPresetId
): ProbabilityAudit {
  if (!legs.length) {
    return {
      verdict: 'FAILS MECHANICS GATE',
      passedCount: 0,
      cautionCount: 0,
      failCount: 1,
      totalCount: 1,
      items: [
        {
          id: 'no-legs',
          label: 'Leg Composition',
          status: 'fail',
          actualValue: '0 legs',
          targetRule: '≥ 1 valid option leg',
          explanation: 'Select a strategy preset or add option contracts to run the pre-trade audit.',
        },
      ],
    };
  }

  const meta = STRATEGY_TEMPLATES[activePreset] ?? STRATEGY_TEMPLATES.custom;
  const minDte = Math.min(...legs.map((l) => l.dte));
  const maxDte = Math.max(...legs.map((l) => l.dte));
  const isCredit = evaluation.netCashflowTotal >= 0;
  const isDiagonal = maxDte > minDte && new Set(legs.map((l) => l.strike)).size > 1;
  const isPmccOrPmcp =
    activePreset === 'poor-mans-covered-call' || activePreset === 'poor-mans-covered-put';
  const isConvexVol =
    activePreset === 'long-call-butterfly' ||
    activePreset === 'long-straddle' ||
    activePreset === 'long-strangle' ||
    activePreset === 'call-ratio-backspread';

  const items: ChecklistItem[] = [];

  // 1. IV Regime Alignment
  const ivSpread = Number((quote.iv30 - quote.hv20).toFixed(1));
  if (isCredit || meta.category === 'Income / Credit') {
    const status: ChecklistItem['status'] =
      quote.ivRank >= 40 && ivSpread >= 0
        ? 'pass'
        : quote.ivRank >= 25
          ? 'caution'
          : 'fail';
    items.push({
      id: 'iv-regime',
      label: 'IV Regime & Risk Premium',
      status,
      actualValue: `IVR ${quote.ivRank} · Spread ${ivSpread >= 0 ? `+${ivSpread}%` : `${ivSpread}%`}`,
      targetRule: 'IVR ≥ 40 & IV30 ≥ HV20',
      explanation:
        status === 'pass'
          ? 'Options are priced rich relative to realized volatility, giving credit sellers positive edge.'
          : status === 'caution'
            ? 'Moderate implied volatility limits premium cushion; tighten stop or narrow width.'
            : 'Selling premium in low IVR (< 25) leaves minimal margin of safety against volatility spikes.',
    });
  } else {
    const status: ChecklistItem['status'] =
      quote.ivRank <= 45 ? 'pass' : quote.ivRank <= 65 ? 'caution' : 'fail';
    items.push({
      id: 'iv-regime',
      label: 'IV Regime (Debit / Long Vol)',
      status,
      actualValue: `IVR ${quote.ivRank} (IV30 ${quote.iv30}%)`,
      targetRule: 'IVR ≤ 45 to avoid overpaying',
      explanation:
        status === 'pass'
          ? 'Implied volatility is reasonable or cheap, reducing post-entry IV crush drag.'
          : status === 'caution'
            ? 'Elevated IV inflates debit cost; consider a credit spread instead.'
            : 'High IVR (> 65) makes long extrinsic options expensive and vulnerable to IV crush.',
    });
  }

  // 2. Probability of Profit (PoP)
  const popTarget = isCredit ? 60 : isConvexVol ? 30 : 45;
  const popCaution = isCredit ? 48 : isConvexVol ? 20 : 35;
  const popStatus: ChecklistItem['status'] =
    evaluation.pop >= popTarget ? 'pass' : evaluation.pop >= popCaution ? 'caution' : 'fail';
  items.push({
    id: 'pop-gate',
    label: 'Probability of Profit (PoP)',
    status: popStatus,
    actualValue: `${evaluation.pop.toFixed(1)}%`,
    targetRule: `≥ ${popTarget}% for ${meta.category}`,
    explanation:
      popStatus === 'pass'
        ? `Lognormal probability density confirms ${evaluation.pop.toFixed(1)}% expiry win rate.`
        : popStatus === 'caution'
          ? 'Win rate is slightly below target; verify reward-to-risk compensates adequately.'
          : 'Low structural probability of profit; widen short strikes or switch structure.',
  });

  // 3. Pricing & Structural Efficiency
  if (isDiagonal || isPmccOrPmcp) {
    const longLeg = legs.find((l) => l.action === 'buy');
    const shortLeg = legs.find((l) => l.action === 'sell');
    const widthDollars =
      longLeg && shortLeg ? Math.abs(shortLeg.strike - longLeg.strike) * 100 : 0;
    const netDebit = Math.max(0, -evaluation.netCashflowTotal);
    const tailPnl =
      longLeg?.type === 'call'
        ? evaluation.curvePoints[evaluation.curvePoints.length - 1]?.expPnl ?? 0
        : evaluation.curvePoints[0]?.expPnl ?? 0;
    const diagPass = widthDollars > netDebit && tailPnl >= 0;
    items.push({
      id: 'pricing-efficiency',
      label: 'Diagonal Overpayment Guard',
      status: diagPass ? 'pass' : 'fail',
      actualValue: `Debit $${netDebit.toFixed(0)} vs Width $${widthDollars.toFixed(0)}`,
      targetRule: 'Strike Width > Net Debit',
      explanation: diagPass
        ? 'Strike width exceeds net debit paid, ensuring a strong move through the short leg still locks in profit.'
        : 'Net debit exceeds strike width — a sharp rally/drop through the short strike would force a loss.',
    });
  } else if (isCredit && evaluation.maxLoss !== null && evaluation.maxProfit !== null) {
    const rr = evaluation.riskRewardRatio ?? 0;
    const effStatus: ChecklistItem['status'] = rr >= 0.30 ? 'pass' : rr >= 0.20 ? 'caution' : 'fail';
    items.push({
      id: 'pricing-efficiency',
      label: 'Credit-to-Risk Efficiency',
      status: effStatus,
      actualValue: `${rr.toFixed(2)}x (${evaluation.maxRoiPct ?? 0}% Max ROI)`,
      targetRule: '≥ 0.30x Reward/Risk (≥ 23% width)',
      explanation:
        effStatus === 'pass'
          ? 'Collected credit provides healthy compensation relative to spread collateral at risk.'
          : effStatus === 'caution'
            ? 'Credit is modest relative to max loss; manage strictly at 2x credit stop.'
            : 'Insufficient credit collected relative to defined risk; adjust strikes closer or skip.',
    });
  } else if (!isCredit && evaluation.maxLoss !== null) {
    const rr = evaluation.riskRewardRatio ?? 99;
    const effStatus: ChecklistItem['status'] = rr >= 1.0 ? 'pass' : rr >= 0.7 ? 'caution' : 'fail';
    items.push({
      id: 'pricing-efficiency',
      label: 'Debit Reward / Risk Ratio',
      status: effStatus,
      actualValue: evaluation.riskRewardRatio !== null ? `${rr.toFixed(2)}x` : 'Uncapped',
      targetRule: '≥ 1.00x potential reward/risk',
      explanation:
        effStatus === 'pass'
          ? 'Asymmetric payoff ratio offers ≥ 1:1 upside relative to net debit risked.'
          : 'Debit cost consumes more than half of potential spread payout.',
    });
  } else {
    items.push({
      id: 'pricing-efficiency',
      label: 'Tail Risk Boundary',
      status: evaluation.maxLoss === null ? 'caution' : 'pass',
      actualValue: evaluation.maxLoss === null ? 'Uncapped Loss' : `$${Math.abs(evaluation.maxLoss).toFixed(0)}`,
      targetRule: 'Defined-risk protective wings',
      explanation:
        evaluation.maxLoss === null
          ? 'Uncapped short leg exposure requires active stop triggers or protective wings.'
          : 'Risk is contractually capped regardless of overnight gap size.',
    });
  }

  // 4. Expiration DTE & Gamma Window
  let dteStatus: ChecklistItem['status'] = 'pass';
  let dteRule = '21–65 DTE front cycle';
  if (isPmccOrPmcp) {
    dteRule = 'LEAP ≥ 150 DTE & Short ≥ 21 DTE';
    dteStatus = maxDte >= 150 && minDte >= 21 ? 'pass' : minDte >= 14 ? 'caution' : 'fail';
  } else {
    dteStatus = minDte >= 21 && minDte <= 65 ? 'pass' : minDte >= 14 ? 'caution' : 'fail';
  }
  items.push({
    id: 'dte-gamma',
    label: 'DTE & Gamma Safety Window',
    status: dteStatus,
    actualValue: maxDte > minDte ? `${minDte}d / ${maxDte}d` : `${minDte} DTE`,
    targetRule: dteRule,
    explanation:
      dteStatus === 'pass'
        ? 'Sufficient time cushion avoids violent late-cycle gamma acceleration and pin risk.'
        : dteStatus === 'caution'
          ? 'Shorter or extended DTE alters theta/gamma balance; monitor closely.'
          : 'Front leg < 14 DTE exposes position to rapid gamma swings and assignment risk.',
  });

  // 5. Technical Entry Alignment
  let techStatus: ChecklistItem['status'] = 'pass';
  let techRule = 'Trend & momentum aligned';
  if (meta.bias === 'Bullish') {
    techRule = 'Spot ≥ EMA20 or RSI < 45';
    techStatus =
      quote.rsi14 > 76
        ? 'caution'
        : quote.price >= quote.ema20 || quote.rsi14 < 45
          ? 'pass'
          : 'caution';
  } else if (meta.bias === 'Bearish') {
    techRule = 'Spot ≤ EMA20 or RSI > 55';
    techStatus =
      quote.rsi14 < 24
        ? 'caution'
        : quote.price <= quote.ema20 || quote.rsi14 > 55
          ? 'pass'
          : 'caution';
  } else {
    techRule = 'RSI 35–68 range-bound';
    techStatus = quote.rsi14 >= 35 && quote.rsi14 <= 68 ? 'pass' : 'caution';
  }
  items.push({
    id: 'technical-align',
    label: 'Technical Structure Alignment',
    status: techStatus,
    actualValue: `RSI ${quote.rsi14} · ${quote.price >= quote.ema20 ? 'Above' : 'Below'} EMA20`,
    targetRule: techRule,
    explanation:
      techStatus === 'pass'
        ? `${quote.symbol} price action and RSI align cleanly with this structure’s directional bias.`
        : `Momentum reading (RSI ${quote.rsi14}) shows short-term stretch against the trade bias; consider waiting for a pullback.`,
  });

  const passedCount = items.filter((i) => i.status === 'pass').length;
  const cautionCount = items.filter((i) => i.status === 'caution').length;
  const failCount = items.filter((i) => i.status === 'fail').length;

  let verdict: ProbabilityAudit['verdict'] = 'HIGH-PROBABILITY CONFIRMED';
  if (failCount > 0) {
    verdict = 'FAILS MECHANICS GATE';
  } else if (cautionCount >= 2 || passedCount < 4) {
    verdict = 'CONDITIONAL — REVIEW CAUTIONS';
  }

  return {
    verdict,
    passedCount,
    cautionCount,
    failCount,
    totalCount: items.length,
    items,
  };
}

export function buildPriceTimeHeatmap(
  legs: StrategyLeg[],
  quote: StockQuote,
  ivShiftPct = 0
): PriceTimeHeatmap {
  const spot = quote.price;
  const r = 0.0425;
  const q = quote.dividendYield || 0;

  if (!legs.length) {
    return {
      daysOffsets: [0],
      dayLabels: ['Today'],
      priceLevels: [spot],
      cells: [[0]],
      maxProfitCell: 0,
      maxLossCell: 0,
    };
  }

  const minDte = Math.min(...legs.map((l) => l.dte));
  const netCashflowPerShare = legs.reduce(
    (acc, leg) => acc + (leg.action === 'sell' ? 1 : -1) * leg.price * leg.qty,
    0
  );

  // 8 time steps from Today (0) to Front Expiration (minDte)
  const dayCols = 7;
  const daysOffsets: number[] = [];
  for (let i = 0; i <= dayCols; i++) {
    daysOffsets.push(Math.round((minDte * i) / dayCols));
  }
  const uniqueDays = Array.from(new Set(daysOffsets));
  const dayLabels = uniqueDays.map((d) =>
    d === 0 ? 'Today' : d === minDte ? `Exp (${d}d)` : `D+${d}`
  );

  // 13 price levels from +12% down to -12% around spot
  const pctSteps = [0.12, 0.09, 0.06, 0.04, 0.02, 0.01, 0, -0.01, -0.02, -0.04, -0.06, -0.09, -0.12];
  const priceLevels = pctSteps.map((pct) => Number((spot * (1 + pct)).toFixed(2)));

  let maxProfitCell = 0;
  let maxLossCell = 0;

  const cells = priceLevels.map((price) =>
    uniqueDays.map((elapsed) => {
      let val = netCashflowPerShare;
      for (const leg of legs) {
        const mult = (leg.action === 'buy' ? 1 : -1) * leg.qty;
        const remDte = Math.max(0, leg.dte - elapsed);
        const theo = blackScholes(
          price,
          leg.strike,
          remDte / 365,
          r,
          q,
          Math.max(0.05, leg.iv * (1 + ivShiftPct / 100)),
          leg.type
        ).price;
        val += mult * theo;
      }
      const pnl = Math.round(val * 100);
      if (pnl > maxProfitCell) maxProfitCell = pnl;
      if (pnl < maxLossCell) maxLossCell = pnl;
      return pnl;
    })
  );

  return {
    daysOffsets: uniqueDays,
    dayLabels,
    priceLevels,
    cells,
    maxProfitCell,
    maxLossCell,
  };
}

export function formatOccFromLeg(symbol: string, leg: StrategyLeg): string {
  const yymmdd = leg.expiration.replace(/-/g, '').slice(2);
  const cp = leg.type === 'call' ? 'C' : 'P';
  const strikeInt = Math.round(leg.strike * 1000)
    .toString()
    .padStart(8, '0');
  return `${symbol}${yymmdd}${cp}${strikeInt}`;
}

export function buildOrderTicketText(
  quote: StockQuote,
  strategyName: string,
  legs: StrategyLeg[],
  evaluation: StrategyEvaluation,
  audit: ProbabilityAudit
): string {
  const formatDollars = (val: number | null, unlimitedLabel = 'Uncapped') => {
    if (val === null) return unlimitedLabel;
    const sign = val > 0 ? '+' : val < 0 ? '-' : '';
    return `${sign}$${Math.abs(val).toLocaleString(undefined, {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })}`;
  };

  const isCredit = evaluation.netCashflowTotal >= 0;
  const orderType = isCredit ? 'NET CREDIT LIMIT' : 'NET DEBIT LIMIT';
  const limitPerSh = Math.abs(evaluation.netCashflowPerShare).toFixed(2);
  const minDte = legs.length ? Math.min(...legs.map((l) => l.dte)) : 30;
  const timeStopDte = minDte >= 21 ? 21 : Math.max(7, Math.floor(minDte / 2));

  const profitTargetText = isCredit
    ? `Close at 50% max credit (+$${Math.round(Math.abs(evaluation.netCashflowTotal) * 0.5)})`
    : evaluation.maxProfit !== null
      ? `Scale out at 65% max profit (+$${Math.round(evaluation.maxProfit * 0.65)})`
      : 'Trail stop / scale at +50% ROI';

  const stopLossText = isCredit
    ? `2x credit stop (-$${Math.round(Math.abs(evaluation.netCashflowTotal) * 2)}) or close at ${timeStopDte} DTE`
    : `Cut at 45% of debit (-$${Math.round(evaluation.minInvestment * 0.45)}) or support break`;

  const legLines = legs
    .map(
      (l, i) =>
        `  ${i + 1}. ${l.action.toUpperCase().padEnd(4)} ${l.qty}x ${formatOccFromLeg(quote.symbol, l)}  |  ${l.expiration} (${l.dte}d)  $${l.strike.toFixed(2)} ${l.type.toUpperCase()}  @ $${l.price.toFixed(2)} (Δ ${l.delta.toFixed(2)})`
    )
    .join('\n');

  const checklistLines = audit.items
    .map(
      (item) =>
        `  [${item.status.toUpperCase().padEnd(7)}] ${item.label}: ${item.actualValue} (Rule: ${item.targetRule})`
    )
    .join('\n');

  return [
    `VESPEROPTIONS VERIFIED TRADE TICKET — ${quote.symbol} @ $${quote.price.toFixed(2)}`,
    `Strategy: ${strategyName}  |  Verdict: ${audit.verdict} (${audit.passedCount}/${audit.totalCount})`,
    `Order:    ${orderType} $${limitPerSh}/sh  (${formatDollars(evaluation.netCashflowTotal)} total)`,
    `Capital:  $${evaluation.minInvestment.toLocaleString()} (${evaluation.investmentType})`,
    `Risk/Rwd: Max Profit ${formatDollars(evaluation.maxProfit)} | Max Loss ${formatDollars(evaluation.maxLoss)} | R:R ${evaluation.riskRewardRatio !== null ? `${evaluation.riskRewardRatio}x` : 'Uncapped'} | PoP ${evaluation.pop.toFixed(1)}%`,
    `BreakEvn: ${evaluation.breakevens.map((b) => `$${b.toFixed(2)}`).join(' / ') || 'None'}`,
    `------------------------------------------------------------`,
    `LEGS:`,
    legLines,
    `------------------------------------------------------------`,
    `HIGH-PROBABILITY AUDIT CHECKLIST:`,
    checklistLines,
    `------------------------------------------------------------`,
    `EXIT & RISK RULES:`,
    `  Target: ${profitTargetText}`,
    `  Stop:   ${stopLossText}`,
    `  Primary Loss Mechanism: ${evaluation.failureModes[0]?.title ?? 'Defined spread risk'}`,
  ].join('\n');
}
