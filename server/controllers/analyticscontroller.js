/**
 * AXENTRA - Analytics Controller
 * Computes all performance metrics from real closed orders.
 * Backend is the source of truth — no hardcoded/fake data.
 *
 * GET /api/analytics?accountId=<id>          → single account
 * GET /api/analytics?accountId=combined      → aggregate all demo accounts for this user
 */

const db = require('../config/db');

// ─── Pure metric computation — no DB calls ────────────────────────────────────

function computeMetrics(trades) {
    // trades: array of { profit, open_price, close_price, lot, symbol, order_type, close_time, account_id }

    const closed = trades.filter(t => t.profit != null);
    const total  = closed.length;

    if (total === 0) {
        return {
            totalTrades: 0, winningTrades: 0, losingTrades: 0,
            winRate: 0, netPnl: 0, grossProfit: 0, grossLoss: 0,
            profitFactor: 0, avgWin: 0, avgLoss: 0,
            maxDrawdown: 0, bestTrade: 0, worstTrade: 0,
            equityCurve: [], bySymbol: {},
        };
    }

    const wins   = closed.filter(t => Number(t.profit) > 0);
    const losses = closed.filter(t => Number(t.profit) < 0);

    const grossProfit = wins.reduce((s, t) => s + Number(t.profit), 0);
    const grossLoss   = Math.abs(losses.reduce((s, t) => s + Number(t.profit), 0));
    const netPnl      = grossProfit - grossLoss;

    const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0;
    const avgWin  = wins.length   > 0 ? grossProfit / wins.length   : 0;
    const avgLoss = losses.length > 0 ? grossLoss   / losses.length : 0;
    const winRate = (wins.length / total) * 100;

    const profits = closed.map(t => Number(t.profit));
    const bestTrade  = Math.max(...profits);
    const worstTrade = Math.min(...profits);

    // ── Equity curve (running cumulative P/L, oldest first) ──────────────────
    // Sort by close_time ascending; fallback to id if no timestamp
    const sorted = [...closed].sort((a, b) => {
        const ta = a.close_time ? new Date(a.close_time).getTime() : (a.id || 0);
        const tb = b.close_time ? new Date(b.close_time).getTime() : (b.id || 0);
        return ta - tb;
    });

    let running = 0;
    const equityCurve = sorted.map(t => {
        running += Number(t.profit);
        return {
            time:   t.close_time || null,
            pnl:    Number(t.profit),
            cumPnl: parseFloat(running.toFixed(2)),
        };
    });

    // ── Max drawdown (peak-to-trough of cumulative P/L curve) ────────────────
    let peak = 0, maxDrawdown = 0, cum = 0;
    sorted.forEach(t => {
        cum += Number(t.profit);
        if (cum > peak) peak = cum;
        const dd = peak - cum;
        if (dd > maxDrawdown) maxDrawdown = dd;
    });

    // ── Per-symbol breakdown ──────────────────────────────────────────────────
    const bySymbol = {};
    closed.forEach(t => {
        const sym = t.symbol || 'UNKNOWN';
        if (!bySymbol[sym]) {
            bySymbol[sym] = { trades: 0, wins: 0, losses: 0, totalPnl: 0 };
        }
        bySymbol[sym].trades++;
        if (Number(t.profit) > 0) bySymbol[sym].wins++;
        else if (Number(t.profit) < 0) bySymbol[sym].losses++;
        bySymbol[sym].totalPnl += Number(t.profit);
    });

    return {
        totalTrades:  total,
        winningTrades: wins.length,
        losingTrades:  losses.length,
        winRate:       parseFloat(winRate.toFixed(1)),
        netPnl:        parseFloat(netPnl.toFixed(2)),
        grossProfit:   parseFloat(grossProfit.toFixed(2)),
        grossLoss:     parseFloat(grossLoss.toFixed(2)),
        profitFactor:  profitFactor === Infinity ? 9999 : parseFloat(profitFactor.toFixed(2)),
        avgWin:        parseFloat(avgWin.toFixed(2)),
        avgLoss:       parseFloat(avgLoss.toFixed(2)),
        maxDrawdown:   parseFloat(maxDrawdown.toFixed(2)),
        bestTrade:     parseFloat(bestTrade.toFixed(2)),
        worstTrade:    parseFloat(worstTrade.toFixed(2)),
        equityCurve,
        bySymbol,
    };
}

// ─── Helper: query closed orders for one or more account IDs ─────────────────

function fetchClosedOrders(accountIds, userId) {
    return new Promise((resolve, reject) => {
        if (!accountIds || accountIds.length === 0) return resolve([]);

        const placeholders = accountIds.map(() => '?').join(',');
        const sql = `
            SELECT o.id, o.account_id, o.symbol, o.order_type, o.lot,
                   o.open_price, o.close_price, o.profit, o.close_time, o.close_reason
            FROM orders o
            JOIN accounts a ON o.account_id = a.id
            WHERE o.account_id IN (${placeholders})
              AND a.user_id = ?
              AND o.status = 'closed'
              AND o.profit IS NOT NULL
            ORDER BY o.close_time ASC, o.id ASC
        `;
        db.query(sql, [...accountIds, userId], (err, rows) => {
            if (err) reject(err);
            else resolve(rows || []);
        });
    });
}

// ─── Helper: fetch all demo account IDs for this user ────────────────────────

function fetchDemoAccountIds(userId) {
    return new Promise((resolve, reject) => {
        db.query(
            `SELECT id FROM accounts WHERE user_id = ? AND account_type = 'demo'`,
            [userId],
            (err, rows) => {
                if (err) reject(err);
                else resolve((rows || []).map(r => r.id));
            }
        );
    });
}

// ─── Helper: fetch one account (verify ownership) ────────────────────────────

function fetchAccount(accountId, userId) {
    return new Promise((resolve, reject) => {
        db.query(
            `SELECT id, name, balance, equity, leverage, account_type
             FROM accounts WHERE id = ? AND user_id = ?`,
            [accountId, userId],
            (err, rows) => {
                if (err) reject(err);
                else resolve(rows && rows[0] ? rows[0] : null);
            }
        );
    });
}

// ─── Main controller ──────────────────────────────────────────────────────────

const getAnalytics = async (req, res) => {
    const userId    = req.user.id;
    const accountId = req.query.accountId || 'combined';

    try {
        let trades = [];
        let accountMeta = null;

        if (accountId === 'combined') {
            // Aggregate all demo accounts for this user
            const demoIds = await fetchDemoAccountIds(userId);
            if (demoIds.length === 0) {
                return res.json({ ...computeMetrics([]), accountId: 'combined', accountName: 'All Demo Accounts', accountIds: [] });
            }
            trades = await fetchClosedOrders(demoIds, userId);
            accountMeta = { name: 'All Demo Accounts', accountIds: demoIds };
        } else {
            const acct = await fetchAccount(accountId, userId);
            if (!acct) return res.status(403).json({ message: 'Unauthorized or account not found' });
            trades = await fetchClosedOrders([accountId], userId);
            accountMeta = { name: acct.name || `Account #${accountId}`, balance: acct.balance, equity: acct.equity, leverage: acct.leverage };
        }

        const metrics = computeMetrics(trades);
        res.json({
            ...metrics,
            accountId,
            accountName: accountMeta.name,
            ...(accountMeta.accountIds ? { accountIds: accountMeta.accountIds } : {}),
            ...(accountMeta.balance != null ? { balance: accountMeta.balance } : {}),
        });

    } catch (err) {
        console.error('[analytics] Error:', err);
        res.status(500).json({ message: 'Failed to compute analytics' });
    }
};

module.exports = { getAnalytics };