/**
 * AXENTRA - Real-Time Market Data Service
 * Broadcasts live streaming quotes (Bid, Ask, Spread, High, Low, 24h Change) via WebSockets.
 * Supported symbols: XAUUSD, BTCUSD, EURUSD, GBPUSD, USDJPY, AUDUSD, USDCAD, USDCHF, NZDUSD,
 *                    NAS100, US30, SPX500, GER40, UK100,
 *                    GRAMEENPHONE, SQURPHARMA, BATBC (Bangladesh / DSE stocks).
 */

const WebSocket = require('ws');
const https     = require('https');

// ─── Bangladesh / DSE Stock Symbol Map ───────────────────────────────────────
// Maps Axentra internal symbol -> Twelve Data REST symbol (exchange suffix .DSE).
// Configurable here; update if the provider changes symbol format.
// Data: polled every 30 s via Twelve Data REST /quote endpoint using INDEX_API_KEY.
// Status is UNAVAILABLE when no key is set, DISCONNECTED on fetch error, LIVE on success.
const DSE_SYMBOL_MAP = {
    'GRAMEENPHONE': 'GP.DSE',
    'SQURPHARMA':   'SQURPHARMA.DSE',
    'BATBC':        'BATBC.DSE',
};
const DSE_SYMBOLS = Object.keys(DSE_SYMBOL_MAP);
const DSE_POLL_INTERVAL_MS = 30_000;   // 30 s polling (free tier allows ~8 req/min)

// Live-fed Forex pairs (real data via Finnhub/OANDA WebSocket)
const FOREX_SYMBOL_MAP = {
    'EURUSD': 'OANDA:EUR_USD',
    'GBPUSD': 'OANDA:GBP_USD',
    'USDJPY': 'OANDA:USD_JPY',
    'AUDUSD': 'OANDA:AUD_USD',
    'USDCAD': 'OANDA:USD_CAD',
    'USDCHF': 'OANDA:USD_CHF',
    'NZDUSD': 'OANDA:NZD_USD'
};
const FOREX_SYMBOLS = Object.keys(FOREX_SYMBOL_MAP);
const FINNHUB_SYMBOL_TO_LOCAL = Object.fromEntries(
    Object.entries(FOREX_SYMBOL_MAP).map(([local, finnhub]) => [finnhub, local])
);

// Live-fed Index symbols (real data via Twelve Data WebSocket)
// Twelve Data symbol -> local Axentra symbol
const INDEX_SYMBOL_MAP = {
    'NAS100': 'NDX',    // NASDAQ-100 index
    'US30':   'DJI',    // Dow Jones Industrial Average
    'SPX500': 'SPX',    // S&P 500 index
    'GER40':  'DAX',    // DAX 40 (Germany)
    'UK100':  'FTSE'    // FTSE 100 (UK)
};
const INDEX_SYMBOLS = Object.keys(INDEX_SYMBOL_MAP);
// Twelve Data symbol -> local symbol (reverse lookup)
const TWELVEDATA_SYMBOL_TO_LOCAL = Object.fromEntries(
    Object.entries(INDEX_SYMBOL_MAP).map(([local, td]) => [td, local])
);

class MarketDataService {
    constructor() {
        // Base market quote prices (Live baseline updated dynamically)
        this.quotes = {
            'XAUUSD': { symbol: 'XAUUSD', name: 'Gold / US Dollar', price: 2418.50, bid: 2418.30, ask: 2418.70, spread: 40, change: 1.25, high: 2428.10, low: 2398.20, digits: 2, status: 'DISCONNECTED' },
            'BTCUSD': { symbol: 'BTCUSD', name: 'Bitcoin / US Dollar', price: 65420.00, bid: 65415.00, ask: 65425.00, spread: 1000, change: 2.84, high: 66400.00, low: 63800.00, digits: 2 },
            'EURUSD': { symbol: 'EURUSD', name: 'Euro / US Dollar', price: 1.0895, bid: 1.08942, ask: 1.08958, spread: 1.6, change: -0.18, high: 1.0920, low: 1.0875, digits: 5, status: 'DISCONNECTED' },
            'GBPUSD': { symbol: 'GBPUSD', name: 'British Pound / USD', price: 1.2862, bid: 1.28612, ask: 1.28628, spread: 1.6, change: 0.35, high: 1.2890, low: 1.2820, digits: 5, status: 'DISCONNECTED' },
            'USDJPY': { symbol: 'USDJPY', name: 'US Dollar / Yen', price: 157.45, bid: 157.442, ask: 157.458, spread: 1.6, change: -0.42, high: 158.20, low: 156.90, digits: 3, status: 'DISCONNECTED' },
            'AUDUSD': { symbol: 'AUDUSD', name: 'Australian Dollar / USD', price: 0.6550, bid: 0.65492, ask: 0.65508, spread: 1.6, change: 0.0, high: 0.6580, low: 0.6520, digits: 5, status: 'DISCONNECTED' },
            'USDCAD': { symbol: 'USDCAD', name: 'US Dollar / Canadian Dollar', price: 1.3650, bid: 1.36492, ask: 1.36508, spread: 1.6, change: 0.0, high: 1.3690, low: 1.3610, digits: 5, status: 'DISCONNECTED' },
            'USDCHF': { symbol: 'USDCHF', name: 'US Dollar / Swiss Franc', price: 0.8850, bid: 0.88492, ask: 0.88508, spread: 1.6, change: 0.0, high: 0.8880, low: 0.8820, digits: 5, status: 'DISCONNECTED' },
            'NZDUSD': { symbol: 'NZDUSD', name: 'New Zealand Dollar / USD', price: 0.6050, bid: 0.60492, ask: 0.60508, spread: 1.6, change: 0.0, high: 0.6080, low: 0.6020, digits: 5, status: 'DISCONNECTED' },
            'NAS100': { symbol: 'NAS100', name: 'US Tech 100 Index',       price: 19850.20, bid: 19849.50, ask: 19850.90, spread: 140, change: 0.95,  high: 19940.00, low: 19680.00, digits: 2, status: 'DISCONNECTED' },
            'US30':   { symbol: 'US30',   name: 'Wall Street 30 Index',     price: 40320.00, bid: 40318.50, ask: 40321.50, spread: 300, change: -0.12, high: 40500.00, low: 40150.00, digits: 2, status: 'DISCONNECTED' },
            'SPX500': { symbol: 'SPX500', name: 'S&P 500 Index',            price:  5820.00, bid:  5819.50, ask:  5820.50, spread: 100, change:  0.50, high:  5870.00, low:  5780.00, digits: 2, status: 'DISCONNECTED' },
            'GER40':  { symbol: 'GER40',  name: 'Germany 40 Index (DAX)',   price: 18250.00, bid: 18248.50, ask: 18251.50, spread: 200, change:  0.30, high: 18400.00, low: 18100.00, digits: 2, status: 'DISCONNECTED' },
            'UK100':  { symbol: 'UK100',  name: 'UK 100 Index (FTSE 100)',  price:  8250.00, bid:  8249.00, ask:  8251.00, spread: 100, change:  0.20, high:  8320.00, low:  8180.00, digits: 2, status: 'DISCONNECTED' },
            // ── Bangladesh / DSE Stocks ──────────────────────────────────────────────
            // category field is used by the client to group symbols in the market watch.
            // Prices below are seed/placeholder values only — never shown as "live".
            // status starts as UNAVAILABLE and changes to LIVE/STALE/DISCONNECTED once
            // the polling adapter connects successfully.
            'GRAMEENPHONE': { symbol: 'GRAMEENPHONE', name: 'Grameenphone Ltd (DSE)', price: 320.00, bid: 319.80, ask: 320.20, spread: 40, change: 0, high: 325.00, low: 315.00, digits: 2, currency: 'BDT', category: 'BD Stocks', status: 'UNAVAILABLE' },
            'SQURPHARMA':   { symbol: 'SQURPHARMA',   name: 'Square Pharma (DSE)',    price: 205.00, bid: 204.80, ask: 205.20, spread: 40, change: 0, high: 210.00, low: 200.00, digits: 2, currency: 'BDT', category: 'BD Stocks', status: 'UNAVAILABLE' },
            'BATBC':        { symbol: 'BATBC',         name: 'BAT Bangladesh (DSE)',   price: 670.00, bid: 669.50, ask: 670.50, spread: 100, change: 0, high: 680.00, low: 660.00, digits: 2, currency: 'BDT', category: 'BD Stocks', status: 'UNAVAILABLE' },
        };

        this.clients = new Set();
        this.wss = null;

        // Live feed health tracking (symbol -> last successful update timestamp)
        this.lastUpdate = {};
        // Live feed status per symbol: 'DISCONNECTED' | 'LIVE' | 'STALE'
        this.feedStatus = { 'XAUUSD': 'DISCONNECTED' };
        this.STALE_THRESHOLD_MS = 8000; // no update in 8s => STALE

        // Initialize Binance Live Crypto WebSocket Integration
        this.connectExternalCryptoStream();

        // Initialize real XAUUSD (Gold) live price feed
        this.connectExternalGoldStream();

        // Initialize real Forex live price feed (EURUSD, GBPUSD, USDJPY, AUDUSD, USDCAD, USDCHF, NZDUSD)
        this.connectExternalForexStream();

        // Initialize real Index live price feed (NAS100, US30, SPX500, GER40, UK100)
        this.connectExternalIndexStream();

        // Initialize Bangladesh / DSE stock polling feed (GRAMEENPHONE, SQURPHARMA, BATBC)
        this.startDsePollingFeed();
        this.startDseFeedHealthMonitor();

        // Start Live Micro Ticker Engine (Sub-second live market ticks)
        this.startTickerEngine();

        // Periodically evaluate feed health (LIVE vs STALE)
        this.startFeedHealthMonitor();

        // Periodically evaluate Forex feed health (LIVE vs STALE vs DISCONNECTED)
        this.startForexFeedHealthMonitor();

        // Periodically evaluate Index feed health (LIVE vs STALE vs DISCONNECTED)
        this.startIndexFeedHealthMonitor();
    }

    // Connect to public Binance live stream for XAUUSD (real gold spot price,
    // via PAXG/USDT — PAX Gold, a token backed 1:1 by physical LBMA gold and
    // priced to track spot XAU/USD closely). No API key required.
    // Mirrors the existing connectExternalCryptoStream() pattern used for BTCUSD.
    connectExternalGoldStream() {
        try {
            this.goldWs = new WebSocket('wss://stream.binance.com:9443/ws/paxgusdt@ticker');

            this.goldWs.on('open', () => {
                console.log('⚡ XAUUSD live gold feed connected (Binance PAXG/USDT)');
            });

            this.goldWs.on('message', (data) => {
                try {
                    const parsed = JSON.parse(data);
                    if (parsed && parsed.c) {
                        const price = parseFloat(parsed.c);
                        const bestBid = parseFloat(parsed.b);
                        const bestAsk = parseFloat(parsed.a);
                        const change = parseFloat(parsed.P);
                        const high = parseFloat(parsed.h);
                        const low = parseFloat(parsed.l);

                        if (!isNaN(price)) {
                            const xau = this.quotes['XAUUSD'];
                            xau.price = price;
                            xau.bid = !isNaN(bestBid) ? bestBid : price;
                            xau.ask = !isNaN(bestAsk) ? bestAsk : price;
                            xau.spread = ((xau.ask - xau.bid) * 100).toFixed(1);
                            if (!isNaN(change)) xau.change = change;
                            if (!isNaN(high)) xau.high = high;
                            if (!isNaN(low)) xau.low = low;

                            this.lastUpdate['XAUUSD'] = Date.now();
                            this.feedStatus['XAUUSD'] = 'LIVE';
                            xau.status = 'LIVE';
                        }
                    }
                } catch (e) {}
            });

            this.goldWs.on('error', () => {
                this.feedStatus['XAUUSD'] = 'DISCONNECTED';
                if (this.quotes['XAUUSD']) this.quotes['XAUUSD'].status = 'DISCONNECTED';
            });

            this.goldWs.on('close', () => {
                this.feedStatus['XAUUSD'] = 'DISCONNECTED';
                if (this.quotes['XAUUSD']) this.quotes['XAUUSD'].status = 'DISCONNECTED';
                setTimeout(() => this.connectExternalGoldStream(), 5000);
            });
        } catch (e) {
            console.log('XAUUSD gold stream connection failed, will retry');
            this.feedStatus['XAUUSD'] = 'DISCONNECTED';
            setTimeout(() => this.connectExternalGoldStream(), 5000);
        }
    }

    // Connect to Finnhub's real-time trade WebSocket for live Forex prices
    // (EURUSD, GBPUSD, USDJPY, AUDUSD, USDCAD, USDCHF, NZDUSD via OANDA feed).
    // Requires FOREX_API_KEY in .env (server-side only). Mirrors the
    // existing connectExternalGoldStream()/connectExternalCryptoStream() pattern.
    connectExternalForexStream() {
        const apiKey = process.env.FOREX_API_KEY;

        if (!apiKey) {
            console.log('⚠️  FOREX_API_KEY not set in .env — live Forex feed disabled (no fake data will be used).');
            FOREX_SYMBOLS.forEach(sym => {
                this.feedStatus[sym] = 'DISCONNECTED';
                if (this.quotes[sym]) this.quotes[sym].status = 'DISCONNECTED';
            });
            return;
        }

        try {
            this.forexWs = new WebSocket(`wss://ws.finnhub.io?token=${apiKey}`);

            this.forexWs.on('open', () => {
                console.log('⚡ Forex live feed connected (Finnhub/OANDA)');
                FOREX_SYMBOLS.forEach(local => {
                    const finnhubSymbol = FOREX_SYMBOL_MAP[local];
                    this.forexWs.send(JSON.stringify({ type: 'subscribe', symbol: finnhubSymbol }));
                });
            });

            this.forexWs.on('message', (data) => {
                try {
                    const parsed = JSON.parse(data);
                    if (parsed && parsed.type === 'trade' && Array.isArray(parsed.data)) {
                        parsed.data.forEach(trade => {
                            const localSymbol = FINNHUB_SYMBOL_TO_LOCAL[trade.s];
                            if (!localSymbol) return;

                            const price = parseFloat(trade.p);
                            if (isNaN(price)) return;

                            const q = this.quotes[localSymbol];
                            if (!q) return;

                            const halfSpread = q.digits === 3 ? 0.008 : 0.00008;
                            q.price = price;
                            q.bid = price - halfSpread;
                            q.ask = price + halfSpread;
                            q.spread = q.digits === 3
                                ? ((q.ask - q.bid) * 100).toFixed(1)
                                : ((q.ask - q.bid) * 10000).toFixed(1);

                            if (q.price > q.high) q.high = q.price;
                            if (q.price < q.low) q.low = q.price;

                            this.lastUpdate[localSymbol] = Date.now();
                            this.feedStatus[localSymbol] = 'LIVE';
                            q.status = 'LIVE';
                        });
                    }
                } catch (e) {}
            });

            this.forexWs.on('error', () => {
                FOREX_SYMBOLS.forEach(sym => { this.feedStatus[sym] = 'DISCONNECTED'; if (this.quotes[sym]) this.quotes[sym].status = 'DISCONNECTED'; });
            });

            this.forexWs.on('close', () => {
                FOREX_SYMBOLS.forEach(sym => { this.feedStatus[sym] = 'DISCONNECTED'; if (this.quotes[sym]) this.quotes[sym].status = 'DISCONNECTED'; });
                setTimeout(() => this.connectExternalForexStream(), 5000);
            });
        } catch (e) {
            console.log('Forex live feed connection failed, will retry');
            FOREX_SYMBOLS.forEach(sym => { this.feedStatus[sym] = 'DISCONNECTED'; });
            setTimeout(() => this.connectExternalForexStream(), 5000);
        }
    }

    // Marks each live Forex symbol LIVE/STALE/DISCONNECTED based on recency
    // of its last real tick. Does not affect XAUUSD, BTCUSD, or simulated symbols.
    startForexFeedHealthMonitor() {
        setInterval(() => {
            const wsOpen = this.forexWs && this.forexWs.readyState === WebSocket.OPEN;

            FOREX_SYMBOLS.forEach(sym => {
                const q = this.quotes[sym];
                if (!q) return;
                const last = this.lastUpdate[sym];

                if (!wsOpen) {
                    this.feedStatus[sym] = 'DISCONNECTED';
                } else if (!last) {
                    this.feedStatus[sym] = 'DISCONNECTED';
                } else if (Date.now() - last > this.STALE_THRESHOLD_MS) {
                    this.feedStatus[sym] = 'STALE';
                } else {
                    this.feedStatus[sym] = 'LIVE';
                }

                q.status = this.feedStatus[sym];
            });
        }, 2000);
    }

    // Connect to Twelve Data real-time WebSocket for live Index prices.
    // Requires INDEX_API_KEY in .env (server-side only).
    // Symbols: NDX (NAS100), DJI (US30), SPX (SPX500), DAX (GER40), FTSE (UK100).
    connectExternalIndexStream() {
        const apiKey = process.env.INDEX_API_KEY;

        if (!apiKey) {
            console.log('⚠️  INDEX_API_KEY not set in .env — live Index feed disabled (no fake data will be used).');
            INDEX_SYMBOLS.forEach(sym => {
                this.feedStatus[sym] = 'DISCONNECTED';
                if (this.quotes[sym]) this.quotes[sym].status = 'DISCONNECTED';
            });
            return;
        }

        try {
            const tdSymbols = Object.values(INDEX_SYMBOL_MAP).join(',');
            this.indexWs = new WebSocket(
                `wss://ws.twelvedata.com/v1/quotes/price?apikey=${apiKey}`
            );

            this.indexWs.on('open', () => {
                console.log('⚡ Index live feed connected (Twelve Data)');
                this.indexWs.send(JSON.stringify({
                    action: 'subscribe',
                    params: { symbols: tdSymbols }
                }));
            });

            this.indexWs.on('message', (data) => {
                try {
                    const parsed = JSON.parse(data);
                    // Twelve Data sends: { event: "price", symbol: "NDX", price: "19850.20", ... }
                    if (parsed && parsed.event === 'price' && parsed.symbol && parsed.price) {
                        const localSymbol = TWELVEDATA_SYMBOL_TO_LOCAL[parsed.symbol];
                        if (!localSymbol) return;

                        const price = parseFloat(parsed.price);
                        if (isNaN(price)) return;

                        const q = this.quotes[localSymbol];
                        if (!q) return;

                        // Derive bid/ask from realistic half-spread per index
                        const halfSpread = { NAS100: 0.50, US30: 1.50, SPX500: 0.30, GER40: 1.00, UK100: 0.50 }[localSymbol] || 0.50;
                        q.price  = price;
                        q.bid    = price - halfSpread;
                        q.ask    = price + halfSpread;
                        q.spread = ((q.ask - q.bid) * 100).toFixed(1);

                        if (q.price > q.high) q.high = q.price;
                        if (q.price < q.low)  q.low  = q.price;

                        this.lastUpdate[localSymbol] = Date.now();
                        this.feedStatus[localSymbol] = 'LIVE';
                        q.status = 'LIVE';
                    }
                } catch (e) {}
            });

            this.indexWs.on('error', () => {
                INDEX_SYMBOLS.forEach(sym => {
                    this.feedStatus[sym] = 'DISCONNECTED';
                    if (this.quotes[sym]) this.quotes[sym].status = 'DISCONNECTED';
                });
            });

            this.indexWs.on('close', () => {
                INDEX_SYMBOLS.forEach(sym => {
                    this.feedStatus[sym] = 'DISCONNECTED';
                    if (this.quotes[sym]) this.quotes[sym].status = 'DISCONNECTED';
                });
                setTimeout(() => this.connectExternalIndexStream(), 5000);
            });
        } catch (e) {
            console.log('Index live feed connection failed, will retry');
            INDEX_SYMBOLS.forEach(sym => { this.feedStatus[sym] = 'DISCONNECTED'; });
            setTimeout(() => this.connectExternalIndexStream(), 5000);
        }
    }

    // Marks each Index symbol LIVE/STALE/DISCONNECTED based on last real tick recency.
    startIndexFeedHealthMonitor() {
        setInterval(() => {
            const wsOpen = this.indexWs && this.indexWs.readyState === WebSocket.OPEN;

            INDEX_SYMBOLS.forEach(sym => {
                const q = this.quotes[sym];
                if (!q) return;
                const last = this.lastUpdate[sym];

                if (!wsOpen) {
                    this.feedStatus[sym] = 'DISCONNECTED';
                } else if (!last) {
                    this.feedStatus[sym] = 'DISCONNECTED';
                } else if (Date.now() - last > this.STALE_THRESHOLD_MS) {
                    this.feedStatus[sym] = 'STALE';
                } else {
                    this.feedStatus[sym] = 'LIVE';
                }

                q.status = this.feedStatus[sym];
            });
        }, 2000);
    }

    // ─── Bangladesh / DSE Stock Polling Feed ──────────────────────────────────
    // No real-time WebSocket is publicly available for DSE stocks.
    // We poll the Twelve Data REST /quote endpoint every 30 s using INDEX_API_KEY.
    // If INDEX_API_KEY is not set → status stays UNAVAILABLE (never faked).
    // This adapter is ready to be swapped for a licensed DSE feed in the future
    // by updating DSE_SYMBOL_MAP and _fetchDseQuote().

    _httpsGet(url) {
        return new Promise((resolve, reject) => {
            https.get(url, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => {
                    try { resolve(JSON.parse(data)); }
                    catch (e) { reject(new Error('Invalid JSON from DSE provider')); }
                });
            }).on('error', reject);
        });
    }

    async _fetchDseQuote(axentraSymbol) {
        const tdSymbol = DSE_SYMBOL_MAP[axentraSymbol];
        const apiKey   = process.env.INDEX_API_KEY;
        if (!apiKey) return null;

        const url = `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(tdSymbol)}&apikey=${apiKey}`;
        const data = await this._httpsGet(url);

        // Twelve Data returns { code: 400, message: '...' } on error
        if (data.code || data.status === 'error') {
            throw new Error(data.message || `Provider error for ${tdSymbol}`);
        }
        if (!data.close && !data.price) {
            throw new Error(`No price data returned for ${tdSymbol}`);
        }

        const price  = parseFloat(data.close || data.price);
        const open   = parseFloat(data.open  || price);
        const high   = parseFloat(data.high  || price);
        const low    = parseFloat(data.low   || price);
        const change = parseFloat(data.percent_change || data.change_percent || 0);

        if (isNaN(price)) throw new Error(`NaN price for ${tdSymbol}`);

        return { price, open, high, low, change };
    }

    startDsePollingFeed() {
        const apiKey = process.env.INDEX_API_KEY;

        if (!apiKey) {
            console.log('⚠️  INDEX_API_KEY not set — Bangladesh DSE stock feed is UNAVAILABLE (will not use fake prices).');
            DSE_SYMBOLS.forEach(sym => {
                this.feedStatus[sym] = 'UNAVAILABLE';
                if (this.quotes[sym]) this.quotes[sym].status = 'UNAVAILABLE';
            });
            return;
        }

        const poll = async () => {
            for (const sym of DSE_SYMBOLS) {
                try {
                    const q = await this._fetchDseQuote(sym);
                    if (!q) continue;

                    const quote = this.quotes[sym];
                    if (!quote) continue;

                    const halfSpread = q.price * 0.0003; // ~0.03% spread for BD stocks
                    quote.price  = q.price;
                    quote.bid    = q.price - halfSpread;
                    quote.ask    = q.price + halfSpread;
                    quote.spread = (halfSpread * 2 * 100).toFixed(0);
                    quote.open   = q.open;
                    quote.high   = q.high;
                    quote.low    = q.low;
                    quote.change = q.change;

                    this.lastUpdate[sym] = Date.now();
                    this.feedStatus[sym] = 'LIVE';
                    quote.status = 'LIVE';
                } catch (err) {
                    const quote = this.quotes[sym];
                    // Do NOT change price; leave last known value. Just mark status.
                    this.feedStatus[sym] = 'DISCONNECTED';
                    if (quote) quote.status = 'DISCONNECTED';
                    console.warn(`[DSE] Failed to fetch ${sym}:`, err.message);
                }

                // Stagger requests: 2s between each symbol to respect rate limits
                await new Promise(r => setTimeout(r, 2000));
            }
        };

        // First poll immediately, then repeat every DSE_POLL_INTERVAL_MS
        poll();
        this._dsePollingTimer = setInterval(poll, DSE_POLL_INTERVAL_MS);
        console.log(`⚡ Bangladesh DSE stock polling feed started (${DSE_SYMBOLS.join(', ')}, every ${DSE_POLL_INTERVAL_MS / 1000}s)`);
    }

    startDseFeedHealthMonitor() {
        setInterval(() => {
            const apiKey = process.env.INDEX_API_KEY;

            DSE_SYMBOLS.forEach(sym => {
                const q    = this.quotes[sym];
                if (!q) return;

                if (!apiKey) {
                    this.feedStatus[sym] = 'UNAVAILABLE';
                    q.status = 'UNAVAILABLE';
                    return;
                }

                const last = this.lastUpdate[sym];
                if (!last) {
                    // Still waiting for first successful poll
                    if (q.status !== 'DISCONNECTED') {
                        this.feedStatus[sym] = 'DISCONNECTED';
                        q.status = 'DISCONNECTED';
                    }
                } else if (Date.now() - last > DSE_POLL_INTERVAL_MS * 3) {
                    // 3 missed polls → STALE
                    this.feedStatus[sym] = 'STALE';
                    q.status = 'STALE';
                }
                // LIVE is set by the poller directly on each successful fetch
            });
        }, 15_000); // check every 15 s
    }

    // ─── XAUUSD health monitor ─────────────────────────────────────────────────
    // Marks XAUUSD LIVE/STALE based on recency of the last real tick received.
    // Does not affect BTCUSD or any simulated forex/index symbols.
    startFeedHealthMonitor() {
        setInterval(() => {
            const last = this.lastUpdate['XAUUSD'];
            const xau = this.quotes['XAUUSD'];
            if (!xau) return;

            const wsOpen = this.goldWs && this.goldWs.readyState === WebSocket.OPEN;

            if (!wsOpen) {
                this.feedStatus['XAUUSD'] = 'DISCONNECTED';
            } else if (!last) {
                this.feedStatus['XAUUSD'] = 'DISCONNECTED';
            } else if (Date.now() - last > this.STALE_THRESHOLD_MS) {
                this.feedStatus['XAUUSD'] = 'STALE';
            } else {
                this.feedStatus['XAUUSD'] = 'LIVE';
            }

            xau.status = this.feedStatus['XAUUSD'];
        }, 2000);
    }

    // Connect to public Binance live stream for BTCUSD
    connectExternalCryptoStream() {
        try {
            const cryptoWs = new WebSocket('wss://stream.binance.com:9443/ws/btcusdt@ticker');
            cryptoWs.on('message', (data) => {
                try {
                    const parsed = JSON.parse(data);
                    if (parsed && parsed.c) {
                        const price = parseFloat(parsed.c);
                        const change = parseFloat(parsed.P);
                        const high = parseFloat(parsed.h);
                        const low = parseFloat(parsed.l);

                        if (!isNaN(price)) {
                            const btc = this.quotes['BTCUSD'];
                            btc.price = price;
                            btc.bid = price - 5.0;
                            btc.ask = price + 5.0;
                            btc.spread = 10.0;
                            btc.change = change;
                            btc.high = high;
                            btc.low = low;
                        }
                    }
                } catch (e) {}
            });

            cryptoWs.on('error', () => {});
            cryptoWs.on('close', () => {
                setTimeout(() => this.connectExternalCryptoStream(), 5000);
            });
        } catch (e) {
            console.log("External stream fallback active");
        }
    }

    // Sub-second quote tick generator for Forex/Gold/Indices
    startTickerEngine() {
        setInterval(() => {
            Object.keys(this.quotes).forEach(symbol => {
                if (symbol === 'BTCUSD') return; // Managed by Binance stream
                if (symbol === 'XAUUSD') return; // Managed by real Binance PAXG/USDT gold feed
                if (FOREX_SYMBOLS.includes(symbol)) return;  // Managed by real Finnhub/OANDA forex feed
                if (INDEX_SYMBOLS.includes(symbol)) return;  // Managed by real Twelve Data index feed
                if (DSE_SYMBOLS.includes(symbol))   return;  // Managed by real Twelve Data DSE polling feed
                const q = this.quotes[symbol];
                
                // Micro tick fluctuation based on asset volatility
                const deltaScale = symbol === 'NAS100' || symbol === 'US30' ? 1.5 : 0.00015;
                const delta = (Math.random() - 0.495) * deltaScale;
                
                q.price = Math.max(0.0001, q.price + delta);
                
                const halfSpread = symbol === 'NAS100' ? 0.70 : symbol === 'US30' ? 1.5 : 0.00008;
                q.bid = q.price - halfSpread;
                q.ask = q.price + halfSpread;
                
                if (q.price > q.high) q.high = q.price;
                if (q.price < q.low) q.low = q.price;

                if (q.digits === 5) {
                    q.spread = ((q.ask - q.bid) * 10000).toFixed(1);
                } else if (q.digits === 3) {
                    q.spread = ((q.ask - q.bid) * 100).toFixed(1);
                } else {
                    q.spread = ((q.ask - q.bid) * 100).toFixed(1);
                }
            });

            // Broadcast quote updates to all connected client WebSockets
            this.broadcastQuotes();
        }, 300); // 300ms live stream tick rate
    }

    // Attach WebSocket server to Express HTTP server
    initWebSocketServer(server) {
        this.wss = new WebSocket.Server({ server, path: '/ws/quotes' });

        this.wss.on('connection', (ws) => {
            this.clients.add(ws);

            // Send immediate quote snapshot on connect
            ws.send(JSON.stringify({ type: 'QUOTES_SNAPSHOT', data: this.quotes }));

            ws.on('close', () => {
                this.clients.delete(ws);
            });

            ws.on('error', () => {
                this.clients.delete(ws);
            });
        });

        console.log("⚡ Live Market Quote WebSocket running at /ws/quotes");
    }

    broadcastQuotes() {
        if (this.clients.size === 0) return;
        const payload = JSON.stringify({ type: 'QUOTES_TICK', data: this.quotes });
        for (const client of this.clients) {
            if (client.readyState === WebSocket.OPEN) {
                client.send(payload);
            }
        }
    }

    getQuotes() {
        return this.quotes;
    }

    getQuote(symbol) {
        return this.quotes[symbol] || null;
    }
}

module.exports = new MarketDataService();