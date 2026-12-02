import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  contractsToCsv,
  getMarketBundle,
  getScannerRows,
} from './server/marketData.ts';
import type { AISentimentAndSignal } from './src/types/market.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '1mb' }));

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/api/market/quote/:symbol', async (req, res) => {
  try {
    const bundle = await getMarketBundle(req.params.symbol);
    if (req.query.format === 'csv') {
      const q = bundle.quote;
      const csv = [
        'symbol,price,change,changePercent,iv30,hv20,ivRank,rsi14,expectedMove1SD,putCallRatio,timestamp',
        `${q.symbol},${q.price},${q.change},${q.changePercent},${q.iv30},${q.hv20},${q.ivRank},${q.rsi14},${q.expectedMove1SD},${q.putCallRatio},${q.timestamp}`,
      ].join('\n');
      res.type('text/csv').send(csv);
      return;
    }
    res.json(bundle.quote);
  } catch (err) {
    console.error('Quote fetch error:', err);
    res.status(500).json({ error: 'Failed to retrieve stock quote.' });
  }
});

app.get('/api/market/candles/:symbol', async (req, res) => {
  try {
    const bundle = await getMarketBundle(req.params.symbol);
    if (req.query.format === 'csv') {
      const csv = [
        'date,open,high,low,close,volume',
        ...bundle.candles.map(
          (c) => `${c.date},${c.open},${c.high},${c.low},${c.close},${c.volume}`
        ),
      ].join('\n');
      res.type('text/csv').send(csv);
      return;
    }
    res.json({ symbol: bundle.quote.symbol, candles: bundle.candles });
  } catch (err) {
    console.error('Candles fetch error:', err);
    res.status(500).json({ error: 'Failed to retrieve historical candles.' });
  }
});

app.get('/api/market/chain/:symbol', async (req, res) => {
  try {
    const bundle = await getMarketBundle(req.params.symbol);
    const dteParam = req.query.dte ? Number(req.query.dte) : null;

    if (req.query.format === 'csv') {
      const cycle = dteParam
        ? bundle.expirations.reduce((prev, curr) =>
            Math.abs(curr.dte - dteParam) < Math.abs(prev.dte - dteParam) ? curr : prev
          )
        : bundle.expirations[2] ?? bundle.expirations[0];
      const csv = contractsToCsv([...cycle.calls, ...cycle.puts]);
      res.type('text/csv').send(csv);
      return;
    }

    res.json(bundle);
  } catch (err) {
    console.error('Options chain error:', err);
    res.status(500).json({ error: 'Failed to retrieve options chain.' });
  }
});

app.get('/api/market/scanner', async (_req, res) => {
  try {
    const rows = await getScannerRows();
    res.json({ updatedAt: new Date().toISOString(), rows });
  } catch (err) {
    console.error('Scanner error:', err);
    res.status(500).json({ error: 'Failed to run options scanner.' });
  }
});

interface AnalyzeRequestBody {
  symbol?: string;
  riskParams?: {
    maxRiskDollars?: number;
    minPopPercent?: number;
    preferredDte?: number;
    riskTolerance?: 'conservative' | 'balanced' | 'aggressive';
  };
}

app.post('/api/ai/analyze', async (req, res) => {
  const body = (req.body || {}) as AnalyzeRequestBody;
  const symbol = (body.symbol || 'SPY').trim().toUpperCase();
  const riskParams = {
    maxRiskDollars: Number(body.riskParams?.maxRiskDollars) || 500,
    minPopPercent: Number(body.riskParams?.minPopPercent) || 65,
    preferredDte: Number(body.riskParams?.preferredDte) || 30,
    riskTolerance: body.riskParams?.riskTolerance || 'balanced',
  };

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'GEMINI_API_KEY is not configured in Settings > Secrets. Add a Gemini API key to enable live AI sentiment and automated signal synthesis.',
    });
    return;
  }

  try {
    const bundle = await getMarketBundle(symbol);
    const q = bundle.quote;
    const cycle =
      bundle.expirations.find((e) => Math.abs(e.dte - riskParams.preferredDte) <= 10) ??
      bundle.expirations[2] ??
      bundle.expirations[0];

    const callVolume = cycle.calls.reduce((a, c) => a + c.volume, 0);
    const putVolume = cycle.puts.reduce((a, c) => a + c.volume, 0);
    const topCallOi = [...cycle.calls]
      .sort((a, b) => b.openInterest - a.openInterest)
      .slice(0, 3)
      .map((c) => `$${c.strike} (${c.openInterest} OI, ${c.volume} Vol)`)
      .join(', ');
    const topPutOi = [...cycle.puts]
      .sort((a, b) => b.openInterest - a.openInterest)
      .slice(0, 3)
      .map((c) => `$${c.strike} (${c.openInterest} OI, ${c.volume} Vol)`)
      .join(', ');

    // Step 1: Gather real-time web sentiment & catalyst grounding via Google Search
    let searchBrief = '';
    const groundingSources: Array<{ title: string; uri: string }> = [];
    try {
      const searchRes = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Summarize the latest market sentiment, recent news catalysts, upcoming earnings or macro events, and analyst/institutional positioning for ${q.symbol} (${q.name}) as of today. Keep it factual and concise.`,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      searchBrief = searchRes.text ?? '';
      const chunks = searchRes.candidates?.[0]?.groundingMetadata?.groundingChunks;
      if (Array.isArray(chunks)) {
        for (const chunk of chunks) {
          const web = (chunk as { web?: { uri?: string; title?: string } }).web;
          if (web?.uri && web?.title && groundingSources.length < 5) {
            groundingSources.push({ title: web.title, uri: web.uri });
          }
        }
      }
    } catch (searchErr) {
      console.warn('Search grounding fallback to quantitative context:', searchErr);
      searchBrief = `Live web search unavailable; evaluate strictly from market structure, volatility spread, and options flow metrics.`;
    }

    // Step 2: Structured options strategy & automated signal synthesis constrained by user's risk parameters
    const prompt = `You are an institutional options strategist and quantitative signal engine.
Analyze ${q.symbol} (${q.name}) using BOTH the live market/options data and recent sentiment brief, and output an automated trading signal strictly tailored to the trader's predefined risk parameters.

LIVE MARKET & TECHNICAL SNAPSHOT:
- Spot Price: $${q.price} (${q.changePercent >= 0 ? '+' : ''}${q.changePercent}%)
- 52W Range: $${q.low52w} - $${q.high52w}
- Key Technicals: EMA20=$${q.ema20}, EMA50=$${q.ema50}, SMA200=$${q.sma200}, VWAP=$${q.vwap}, RSI(14)=${q.rsi14}, ATR(14)=$${q.atr14}
- Support / Resistance: $${q.supportLevel} / $${q.resistanceLevel}

OPTIONS FLOW & VOLATILITY REGIME (${cycle.dte} DTE cycle, exp ${cycle.date}):
- IV30: ${q.iv30}% vs HV20: ${q.hv20}% (IV-HV Spread: ${(q.iv30 - q.hv20).toFixed(1)}%)
- IV Rank: ${q.ivRank}/100 | IV Percentile: ${q.ivPercentile}%
- 1-SD Expected Move (${cycle.dte}D): ±$${cycle.expectedMove} (±${cycle.expectedMovePct}%)
- Put/Call Volume Ratio: ${q.putCallRatio} (Cycle Call Vol: ${callVolume}, Put Vol: ${putVolume})
- Heavy Call OI Strikes: ${topCallOi}
- Heavy Put OI Strikes: ${topPutOi}
- Available Strikes near Spot: ${cycle.calls.map((c) => c.strike).join(', ')}

RECENT NEWS & SENTIMENT BRIEF:
${searchBrief}

PREDEFINED TRADER RISK PARAMETERS (MUST RESPECT):
- Max Risk Per Trade: $${riskParams.maxRiskDollars}
- Minimum Probability of Profit Target: ${riskParams.minPopPercent}%
- Target Expiration DTE: ~${riskParams.preferredDte} days (use ${cycle.dte} DTE from chain)
- Risk Tolerance Profile: ${riskParams.riskTolerance}

Pick the optimal strategyId from: "poor-mans-covered-call", "poor-mans-covered-put", "bull-put-credit", "bear-call-credit", "cash-secured-put", "jade-lizard", "short-strangle", "iron-condor", "iron-butterfly", "long-call-butterfly", "broken-wing-butterfly", "bull-call-debit", "bear-put-debit", "long-call", "long-put", "call-ratio-backspread", "long-straddle", "long-strangle", "reverse-iron-condor", "calendar-spread", "double-diagonal", "risk-reversal".
Be critical: explicitly state the strongest counter-thesis and how the recommended structure can lose money. Ensure the automationSignal.legs strikes match the available strikes list.`;

    const analysisRes = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            directionalBias: {
              type: Type.STRING,
              description: 'One of: Bullish, Bearish, Neutral, Two-Sided',
            },
            volatilityBias: {
              type: Type.STRING,
              description:
                'One of: Sell Volatility (IV Contraction), Buy Volatility (IV Expansion), Balanced',
            },
            conviction: {
              type: Type.STRING,
              description: 'One of: High, Moderate, Low',
            },
            summary: { type: Type.STRING },
            sentimentFactors: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  factor: { type: Type.STRING },
                  stance: { type: Type.STRING },
                  impact: { type: Type.STRING },
                  detail: { type: Type.STRING },
                },
                required: ['factor', 'stance', 'impact', 'detail'],
              },
            },
            catalystRisks: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            counterThesis: { type: Type.STRING },
            recommendedTrade: {
              type: Type.OBJECT,
              properties: {
                strategyId: { type: Type.STRING },
                strategyName: { type: Type.STRING },
                thesis: { type: Type.STRING },
                entryUnderlyingZone: { type: Type.STRING },
                entryOptionLimit: { type: Type.STRING },
                stopLossRule: { type: Type.STRING },
                profitTargetRule: { type: Type.STRING },
                timeStopRule: { type: Type.STRING },
                maxRiskNote: { type: Type.STRING },
              },
              required: [
                'strategyId',
                'strategyName',
                'thesis',
                'entryUnderlyingZone',
                'entryOptionLimit',
                'stopLossRule',
                'profitTargetRule',
                'timeStopRule',
                'maxRiskNote',
              ],
            },
            automationSignal: {
              type: Type.OBJECT,
              properties: {
                signalType: { type: Type.STRING },
                symbol: { type: Type.STRING },
                strategy: { type: Type.STRING },
                orderType: { type: Type.STRING },
                limitPriceEstimate: { type: Type.NUMBER },
                underlyingEntryMin: { type: Type.NUMBER },
                underlyingEntryMax: { type: Type.NUMBER },
                underlyingStopTrigger: { type: Type.NUMBER },
                takeProfitPctOfMax: { type: Type.NUMBER },
                maxDteHold: { type: Type.INTEGER },
                legs: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      action: { type: Type.STRING },
                      type: { type: Type.STRING },
                      targetDelta: { type: Type.NUMBER },
                      strike: { type: Type.NUMBER },
                      dte: { type: Type.INTEGER },
                      qty: { type: Type.INTEGER },
                    },
                    required: ['action', 'type', 'targetDelta', 'strike', 'dte', 'qty'],
                  },
                },
              },
              required: [
                'signalType',
                'symbol',
                'strategy',
                'orderType',
                'limitPriceEstimate',
                'underlyingEntryMin',
                'underlyingEntryMax',
                'underlyingStopTrigger',
                'takeProfitPctOfMax',
                'maxDteHold',
                'legs',
              ],
            },
          },
          required: [
            'directionalBias',
            'volatilityBias',
            'conviction',
            'summary',
            'sentimentFactors',
            'catalystRisks',
            'counterThesis',
            'recommendedTrade',
            'automationSignal',
          ],
        },
      },
    });

    const rawText = (analysisRes.text ?? '').trim();
    const parsed = JSON.parse(rawText) as Omit<
      AISentimentAndSignal,
      'ticker' | 'analyzedAt' | 'groundingSources'
    >;

    const result: AISentimentAndSignal = {
      ...parsed,
      ticker: q.symbol,
      analyzedAt: new Date().toISOString(),
      groundingSources,
    };

    res.json(result);
  } catch (err) {
    console.error('Gemini AI analysis failed:', err);
    const message = err instanceof Error ? err.message : 'AI analysis failed';
    res.status(500).json({ error: message });
  }
});

app.post('/api/ai/webhook-preview', (req, res) => {
  const payload = req.body;
  if (!payload || typeof payload !== 'object') {
    res.status(400).json({ error: 'Invalid signal payload.' });
    return;
  }
  res.json({
    dispatched: true,
    validationStatus: 'SCHEMA_VALID',
    receivedAt: new Date().toISOString(),
    echoedPayload: payload,
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VesperOptions server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
