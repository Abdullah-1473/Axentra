/**
 * AXENTRA - Historical Candle Data Route
 * Server-side proxy: fetches OHLCV candle history from Twelve Data REST API
 * and returns it to the client. The API key never leaves the server.
 *
 * GET /api/candles?symbol=XAUUSD&timeframe=5m&limit=500
 *
 * Supported symbols: all symbols in marketDataService.
 * Supported timeframes: 1m, 5m, 15m, 30m, 1h, 4h, 1d
 */

const express = require('express');
const router  = express.Router();
const https   = require('https');

// Map Axentra internal symbol -> Twelve Data REST symbol
const TD_SYMBOL_MAP = {
    // Forex (type=forex for TD)
    'EURUSD': { symbol: 'EUR/USD',  type: 'forex' },
    'GBPUSD': { symbol: 'GBP/USD',  type: 'forex' },
    'USDJPY': { symbol: 'USD/JPY',  type: 'forex' },
    'AUDUSD': { symbol: 'AUD/USD',  type: 'forex' },
    'USDCAD': { symbol: 'USD/CAD',  type: 'forex' },
    'USDCHF': { symbol: 'USD/CHF',  type: 'forex' },
    'NZDUSD': { symbol: 'NZD/USD',  type: 'forex' },
    // Metals (commodity)
    'XAUUSD': { symbol: 'XAU/USD',  type: 'commodity' },
    // Crypto
    'BTCUSD': { symbol: 'BTC/USD',  type: 'digital_currency', exchange: 'Coinbase' },
    // Indices
    'NAS100': { symbol: 'NDX',      type: 'index' },
    'US30':   { symbol: 'DJI',      type: 'index' },
    'SPX500': { symbol: 'SPX',      type: 'index' },
    'GER40':  { symbol: 'DAX',      type: 'index', exchange: 'XETR' },
    'UK100':  { symbol: 'FTSE',     type: 'index' },
};

// Map Axentra timeframe string -> Twelve Data interval parameter
const TD_INTERVAL_MAP = {
    '1m':  '1min',
    '5m':  '5min',
    '15m': '15min',
    '30m': '30min',
    '1h':  '1h',
    '4h':  '4h',
    '1d':  '1day',
};

function httpsGet(url) {
    return new Promise((resolve, reject) => {
        https.get(url, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try { resolve(JSON.parse(data)); }
                catch (e) { reject(new Error('Invalid JSON from provider')); }
            });
        }).on('error', reject);
    });
}

router.get('/', async (req, res) => {
    const { symbol, timeframe, limit } = req.query;

    if (!symbol || !timeframe) {
        return res.status(400).json({ error: 'symbol and timeframe are required' });
    }

    const mapping  = TD_SYMBOL_MAP[symbol.toUpperCase()];
    const interval = TD_INTERVAL_MAP[timeframe];

    if (!mapping || !interval) {
        return res.status(400).json({ error: `Unsupported symbol or timeframe: ${symbol} ${timeframe}` });
    }

    const apiKey = process.env.INDEX_API_KEY;
    if (!apiKey) {
        return res.status(503).json({
            error: 'Candle history unavailable: INDEX_API_KEY not configured',
            hint:  'Set INDEX_API_KEY in server/.env (get a free key at twelvedata.com)'
        });
    }

    const outputsize = Math.min(5000, Math.max(10, parseInt(limit) || 500));
    const tdSymbol   = encodeURIComponent(mapping.symbol);
    let url = `https://api.twelvedata.com/time_series?symbol=${tdSymbol}&interval=${interval}&outputsize=${outputsize}&apikey=${apiKey}&format=JSON`;
    if (mapping.exchange) url += `&exchange=${encodeURIComponent(mapping.exchange)}`;

    try {
        const data = await httpsGet(url);

        if (data.status === 'error' || data.code) {
            console.warn(`[candles] Twelve Data error for ${symbol}:`, data.message || data);
            return res.status(502).json({
                error: data.message || 'Provider returned an error',
                code:  data.code
            });
        }

        if (!Array.isArray(data.values) || data.values.length === 0) {
            return res.status(404).json({ error: `No candle data available for ${symbol} ${timeframe}` });
        }

        // Transform to lightweight-charts / standard OHLCV format
        // Twelve Data returns newest-first; reverse to oldest-first for charting
        const candles = data.values
            .slice()
            .reverse()
            .map(v => ({
                time:   Math.floor(new Date(v.datetime).getTime() / 1000), // unix seconds
                open:   parseFloat(v.open),
                high:   parseFloat(v.high),
                low:    parseFloat(v.low),
                close:  parseFloat(v.close),
                volume: v.volume ? parseFloat(v.volume) : undefined,
            }))
            .filter(c => !isNaN(c.open) && !isNaN(c.close));

        res.json({
            symbol,
            timeframe,
            provider: 'Twelve Data',
            count:    candles.length,
            candles,
        });
    } catch (err) {
        console.error('[candles] Fetch error:', err.message);
        res.status(502).json({ error: 'Failed to fetch candle data from provider' });
    }
});

module.exports = router;