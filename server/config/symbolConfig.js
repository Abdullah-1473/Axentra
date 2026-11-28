/**
 * AXENTRA — Symbol Configuration
 * Single source of truth for trading rules per symbol.
 * Used by both the margin engine and the order controller.
 *
 * Fields:
 *   contractSize  — notional units per 1.00 lot
 *   tickSize      — smallest price movement (e.g. 0.00001 for 5-digit Forex)
 *   tickValue     — P/L per tick per 1 lot in the account currency (USD)
 *   minLot        — minimum order size in lots
 *   maxLot        — maximum order size in lots
 *   lotStep       — lot increment
 *   digits        — price decimal places
 *   marginMode    — 'forex' | 'cfd' | 'crypto' | 'stock'
 *                   forex  : margin = (lot × contractSize × price) / leverage
 *                   cfd    : margin = (lot × contractSize × price) / leverage
 *                   crypto : margin = (lot × contractSize × price) / leverage
 *                   stock  : margin = (lot × contractSize × price) / leverage
 *                   (formula is identical; kept for future exchange-specific overrides)
 *   currency      — quote currency (determines final USD conversion; currently all USD/BDT)
 *   sessions      — null (24h) or array of { open, close } in UTC "HH:MM" for trading-hours check
 *   category      — for grouping / display
 */

const SYMBOLS = {
    // ── Metals ─────────────────────────────────────────────────────────────────
    XAUUSD: {
        name:         'Gold / US Dollar',
        contractSize: 100,          // 100 troy oz per lot
        tickSize:     0.01,
        tickValue:    1.00,         // $1 per tick per lot (100 oz × $0.01)
        minLot:       0.01,
        maxLot:       50.00,
        lotStep:      0.01,
        digits:       2,
        marginMode:   'cfd',
        currency:     'USD',
        sessions:     null,         // 23h/day Mon–Fri (approx); treat as 24h for simplicity
        category:     'Metals & Crypto',
    },

    // ── Crypto ─────────────────────────────────────────────────────────────────
    BTCUSD: {
        name:         'Bitcoin / US Dollar',
        contractSize: 1,            // 1 BTC per lot
        tickSize:     0.01,
        tickValue:    0.01,         // $0.01 per tick per lot
        minLot:       0.001,
        maxLot:       10.00,
        lotStep:      0.001,
        digits:       2,
        marginMode:   'crypto',
        currency:     'USD',
        sessions:     null,         // 24/7
        category:     'Metals & Crypto',
    },

    // ── Major Forex ─────────────────────────────────────────────────────────────
    EURUSD: {
        name:         'Euro / US Dollar',
        contractSize: 100000,
        tickSize:     0.00001,
        tickValue:    1.00,         // $10 per pip (0.0001) per lot = $1 per tick per lot
        minLot:       0.01,
        maxLot:       100.00,
        lotStep:      0.01,
        digits:       5,
        marginMode:   'forex',
        currency:     'USD',
        sessions:     null,         // 24h Mon–Fri
        category:     'Forex',
    },
    GBPUSD: {
        name:         'British Pound / US Dollar',
        contractSize: 100000,
        tickSize:     0.00001,
        tickValue:    1.00,
        minLot:       0.01,
        maxLot:       100.00,
        lotStep:      0.01,
        digits:       5,
        marginMode:   'forex',
        currency:     'USD',
        sessions:     null,
        category:     'Forex',
    },
    USDJPY: {
        name:         'US Dollar / Japanese Yen',
        contractSize: 100000,
        tickSize:     0.001,
        tickValue:    0.01,         // Approx $0.009/tick/lot at ~150 JPY/USD; simplified
        minLot:       0.01,
        maxLot:       100.00,
        lotStep:      0.01,
        digits:       3,
        marginMode:   'forex',
        currency:     'USD',
        sessions:     null,
        category:     'Forex',
    },
    AUDUSD: {
        name:         'Australian Dollar / US Dollar',
        contractSize: 100000,
        tickSize:     0.00001,
        tickValue:    1.00,
        minLot:       0.01,
        maxLot:       100.00,
        lotStep:      0.01,
        digits:       5,
        marginMode:   'forex',
        currency:     'USD',
        sessions:     null,
        category:     'Forex',
    },
    USDCAD: {
        name:         'US Dollar / Canadian Dollar',
        contractSize: 100000,
        tickSize:     0.00001,
        tickValue:    0.76,         // Approx 1/1.36; simplified to 0.76 per tick per lot
        minLot:       0.01,
        maxLot:       100.00,
        lotStep:      0.01,
        digits:       5,
        marginMode:   'forex',
        currency:     'USD',
        sessions:     null,
        category:     'Forex',
    },
    USDCHF: {
        name:         'US Dollar / Swiss Franc',
        contractSize: 100000,
        tickSize:     0.00001,
        tickValue:    1.10,         // Approx 1/0.885; simplified
        minLot:       0.01,
        maxLot:       100.00,
        lotStep:      0.01,
        digits:       5,
        marginMode:   'forex',
        currency:     'USD',
        sessions:     null,
        category:     'Forex',
    },
    NZDUSD: {
        name:         'New Zealand Dollar / US Dollar',
        contractSize: 100000,
        tickSize:     0.00001,
        tickValue:    1.00,
        minLot:       0.01,
        maxLot:       100.00,
        lotStep:      0.01,
        digits:       5,
        marginMode:   'forex',
        currency:     'USD',
        sessions:     null,
        category:     'Forex',
    },

    // ── Indices ─────────────────────────────────────────────────────────────────
    NAS100: {
        name:         'US Tech 100 (NASDAQ)',
        contractSize: 1,
        tickSize:     0.25,
        tickValue:    0.25,         // $0.25 per tick per lot
        minLot:       0.10,
        maxLot:       500.00,
        lotStep:      0.10,
        digits:       2,
        marginMode:   'cfd',
        currency:     'USD',
        // NYSE Arca / CME: Mon–Fri roughly 23:00–22:00 UTC (nearly 24h); simplified
        sessions:     null,
        category:     'Indices',
    },
    US30: {
        name:         'Wall Street 30 (DJIA)',
        contractSize: 1,
        tickSize:     1.00,
        tickValue:    1.00,
        minLot:       0.10,
        maxLot:       500.00,
        lotStep:      0.10,
        digits:       2,
        marginMode:   'cfd',
        currency:     'USD',
        sessions:     null,
        category:     'Indices',
    },
    SPX500: {
        name:         'S&P 500 Index',
        contractSize: 1,
        tickSize:     0.25,
        tickValue:    0.25,
        minLot:       0.10,
        maxLot:       500.00,
        lotStep:      0.10,
        digits:       2,
        marginMode:   'cfd',
        currency:     'USD',
        sessions:     null,
        category:     'Indices',
    },
    GER40: {
        name:         'Germany 40 (DAX)',
        contractSize: 1,
        tickSize:     0.50,
        tickValue:    0.50,
        minLot:       0.10,
        maxLot:       500.00,
        lotStep:      0.10,
        digits:       2,
        marginMode:   'cfd',
        currency:     'USD',
        // Eurex: Mon–Fri 07:00–21:00 UTC (European session); weekend closed
        sessions: [{ open: '07:00', close: '21:00', days: [1, 2, 3, 4, 5] }],
        category:     'Indices',
    },
    UK100: {
        name:         'UK 100 (FTSE 100)',
        contractSize: 1,
        tickSize:     0.50,
        tickValue:    0.50,
        minLot:       0.10,
        maxLot:       500.00,
        lotStep:      0.10,
        digits:       2,
        marginMode:   'cfd',
        currency:     'USD',
        // ICE/LSE: Mon–Fri 08:00–16:30 UTC
        sessions: [{ open: '08:00', close: '16:30', days: [1, 2, 3, 4, 5] }],
        category:     'Indices',
    },

    // ── Bangladesh / DSE Stocks ─────────────────────────────────────────────────
    GRAMEENPHONE: {
        name:         'Grameenphone Ltd (DSE)',
        contractSize: 1,            // 1 share per lot
        tickSize:     0.10,
        tickValue:    0.10,         // BDT-denominated; margin calc treats BDT as USD for simplicity
        minLot:       1,
        maxLot:       10000,
        lotStep:      1,
        digits:       2,
        marginMode:   'stock',
        currency:     'BDT',
        // DSE: Mon–Thu 10:30–14:30 BD time (UTC+6) = 04:30–08:30 UTC; Fri closed
        sessions: [{ open: '04:30', close: '08:30', days: [1, 2, 3, 4] }],
        category:     'BD Stocks',
    },
    SQURPHARMA: {
        name:         'Square Pharma (DSE)',
        contractSize: 1,
        tickSize:     0.10,
        tickValue:    0.10,
        minLot:       1,
        maxLot:       10000,
        lotStep:      1,
        digits:       2,
        marginMode:   'stock',
        currency:     'BDT',
        sessions: [{ open: '04:30', close: '08:30', days: [1, 2, 3, 4] }],
        category:     'BD Stocks',
    },
    BATBC: {
        name:         'BAT Bangladesh (DSE)',
        contractSize: 1,
        tickSize:     0.10,
        tickValue:    0.10,
        minLot:       1,
        maxLot:       10000,
        lotStep:      1,
        digits:       2,
        marginMode:   'stock',
        currency:     'BDT',
        sessions: [{ open: '04:30', close: '08:30', days: [1, 2, 3, 4] }],
        category:     'BD Stocks',
    },
};

/**
 * Get config for a symbol. Returns null if unknown.
 */
function getSymbolConfig(symbol) {
    return SYMBOLS[(symbol || '').toUpperCase()] || null;
}

/**
 * Calculate required margin in account currency (USD).
 *   margin = (lot × contractSize × price) / leverage
 *
 * @param {string} symbol
 * @param {number} lot
 * @param {number} price  — current market price (ask for buy, bid for sell)
 * @param {number} leverage  — numeric leverage value (e.g. 100 for 1:100)
 * @returns {number} required margin in USD (or BDT for BD stocks, treated numerically)
 */
function calcRequiredMargin(symbol, lot, price, leverage) {
    const cfg = getSymbolConfig(symbol);
    if (!cfg) return 0;
    return (lot * cfg.contractSize * price) / leverage;
}

/**
 * Validate a lot size against symbol rules.
 * @returns {string|null} error message or null if valid
 */
function validateLot(symbol, lot) {
    const cfg = getSymbolConfig(symbol);
    if (!cfg) return `Unknown symbol: ${symbol}`;

    const { minLot, maxLot, lotStep } = cfg;

    if (isNaN(lot) || lot <= 0)         return `Lot must be a positive number`;
    if (lot < minLot)                   return `Minimum lot for ${symbol} is ${minLot}`;
    if (lot > maxLot)                   return `Maximum lot for ${symbol} is ${maxLot}`;

    // Check lot step: lot must be a multiple of lotStep (within floating-point tolerance)
    const steps  = Math.round(lot / lotStep);
    const snapped = parseFloat((steps * lotStep).toFixed(10));
    if (Math.abs(lot - snapped) > 1e-8) {
        return `Lot size must be a multiple of ${lotStep} for ${symbol}`;
    }

    return null;
}

/**
 * Check if current UTC time is within any of the symbol's trading sessions.
 * Returns true (allow) if sessions is null (symbol trades 24h) or if current
 * time falls inside a listed session window.
 *
 * @param {string} symbol
 * @param {Date}   [now]  — defaults to new Date()
 * @returns {{ ok: boolean, message?: string }}
 */
function checkSession(symbol, now) {
    const cfg = getSymbolConfig(symbol);
    if (!cfg || !cfg.sessions) return { ok: true };

    const d   = now || new Date();
    const day = d.getUTCDay();    // 0=Sun, 1=Mon … 6=Sat
    const hh  = d.getUTCHours();
    const mm  = d.getUTCMinutes();
    const nowMins = hh * 60 + mm;

    for (const s of cfg.sessions) {
        if (s.days && !s.days.includes(day)) continue;
        const [oh, om] = s.open.split(':').map(Number);
        const [ch, cm] = s.close.split(':').map(Number);
        if (nowMins >= oh * 60 + om && nowMins < ch * 60 + cm) {
            return { ok: true };
        }
    }

    const dayNames = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    return {
        ok:      false,
        message: `${symbol} market is currently closed (outside trading hours)`
    };
}

module.exports = { SYMBOLS, getSymbolConfig, calcRequiredMargin, validateLot, checkSession };