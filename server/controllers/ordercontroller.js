const db = require("../config/db");
const {
    getSymbolConfig,
    calcRequiredMargin,
    validateLot,
    checkSession,
} = require("../config/symbolConfig");

const paperBroker = require('../services/paperBroker');

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Contract size from symbolConfig / paperBroker.
 * Used by P/L calculation — keeps existing behaviour intact for unknown symbols.
 */
function getContractSize(symbol) {
    return paperBroker.getContractSize(symbol);
}

/**
 * Server-side realized P/L calculation.
 * Never trust the frontend for this value.
 */
function calculatePnL(orderType, openPrice, closePrice, lot, symbol) {
    return paperBroker.calculatePnL(orderType, openPrice, closePrice, lot, symbol);
}

/**
 * Compute total used margin for all open orders of an account.
 * Used for margin-sufficiency check before placing a new order.
 */
function calcUsedMargin(openOrders, leverage) {
    return openOrders.reduce((sum, o) => {
        const cfg   = getSymbolConfig(o.symbol);
        const cs    = cfg ? cfg.contractSize : getContractSize(o.symbol);
        const price = parseFloat(o.open_price || 0);
        return sum + (parseFloat(o.lot || 0) * cs * price) / leverage;
    }, 0);
}

// ─── Create Order (Market & Pending) ──────────────────────────────────────────
const createOrder = (req, res) => {
    const accountId   = req.body.accountId;
    const orderType   = (req.body.orderType || 'buy').toLowerCase();
    const symbol      = (req.body.symbol   || 'XAUUSD').toUpperCase();
    const lot         = parseFloat(req.body.lot    || 0.01);
    const stopLoss    = req.body.stopLoss    ? parseFloat(req.body.stopLoss)    : null;
    const takeProfit  = req.body.takeProfit  ? parseFloat(req.body.takeProfit)  : null;
    const openPrice   = parseFloat(req.body.openPrice  || 0);
    const triggerPrice = req.body.triggerPrice ? parseFloat(req.body.triggerPrice) : openPrice;
    const userId      = req.user.id;

    if (!accountId) return res.status(400).json({ message: 'Account ID is required' });

    // ── Symbol validation ──────────────────────────────────────────────────────
    const cfg = getSymbolConfig(symbol);
    if (!cfg) return res.status(400).json({ message: `Unknown symbol: ${symbol}` });

    // ── Lot validation ─────────────────────────────────────────────────────────
    const lotErr = validateLot(symbol, lot);
    if (lotErr) return res.status(400).json({ message: lotErr });

    // ── Session validation (market orders only) ────────────────────────────────
    const isPending = ['buy_limit', 'sell_limit', 'buy_stop', 'sell_stop'].includes(orderType);
    if (!isPending) {
        const sessionCheck = checkSession(symbol);
        if (!sessionCheck.ok) {
            return res.status(400).json({ message: sessionCheck.message });
        }
    }

    // ── Price validation ───────────────────────────────────────────────────────
    if (isNaN(openPrice) || openPrice <= 0) {
        return res.status(400).json({ message: 'Invalid order price' });
    }

    // ── Account + margin validation ────────────────────────────────────────────
    db.query(
        'SELECT * FROM accounts WHERE id = ? AND user_id = ?',
        [accountId, userId],
        (err, accounts) => {
            if (err)                    return res.status(500).json({ message: 'Server Error' });
            if (!accounts.length)       return res.status(403).json({ message: 'Unauthorized Account' });

            const account  = accounts[0];
            const leverage = parseInt((account.leverage || '1:100').replace('1:', '') || 100);
            const balance  = parseFloat(account.balance || 0);
            const equity   = parseFloat(account.equity  || balance);

            // Load existing open orders to compute current used margin
            db.query(
                "SELECT * FROM orders WHERE account_id = ? AND status = 'open'",
                [accountId],
                (err2, openOrders) => {
                    if (err2) return res.status(500).json({ message: 'Server Error' });

                    const usedMargin    = calcUsedMargin(openOrders, leverage);
                    const freeMargin    = equity - usedMargin;

                    // Server-side execution price derivation from live quote (BUY -> ASK, SELL -> BID)
                    const liveExecPrice = paperBroker.getExecutionPrice(symbol, isPending ? null : orderType);
                    const finalOpenPrice = (!isPending && liveExecPrice) ? liveExecPrice : openPrice;

                    const reqMargin     = calcRequiredMargin(symbol, lot, finalOpenPrice, leverage);

                    // Margin check only for market orders (pending orders reserve margin on trigger)
                    if (!isPending && reqMargin > freeMargin) {
                        return res.status(400).json({
                            message: `Insufficient margin. Required: $${reqMargin.toFixed(2)}, Free: $${freeMargin.toFixed(2)}`,
                            code:    'INSUFFICIENT_MARGIN',
                            requiredMargin: reqMargin,
                            freeMargin,
                        });
                    }

                    // ── Insert order ───────────────────────────────────────────────────────────
                    const initialStatus = isPending ? 'pending' : 'open';

                    const sql = `
                        INSERT INTO orders
                            (account_id, order_type, symbol, lot, open_price, trigger_price,
                             stop_loss, take_profit, status)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    `;

                    db.query(
                        sql,
                        [accountId, orderType, symbol, lot, finalOpenPrice, triggerPrice,
                         stopLoss, takeProfit, initialStatus],
                        (err3, result) => {
                            if (err3) {
                                console.log(err3);
                                return res.status(500).json({ message: 'Order Placement Failed' });
                            }

                            res.json({
                                message:       isPending ? 'Pending Order Placed Successfully' : 'Order Opened Successfully',
                                orderId:       result.insertId,
                                status:        initialStatus,
                                requiredMargin: reqMargin,
                                freeMarginAfter: isPending ? freeMargin : freeMargin - reqMargin,
                            });
                        }
                    );
                }
            );
        }
    );
};

// ─── Get Active & Pending Orders ──────────────────────────────────────────────
const getOrders = (req, res) => {
    const accountId = req.params.accountId;
    const userId    = req.user.id;

    db.query(
        'SELECT * FROM accounts WHERE id = ? AND user_id = ?',
        [accountId, userId],
        (err, account) => {
            if (err || !account.length) return res.status(403).json({ message: 'Unauthorized Account' });

            db.query(
                "SELECT * FROM orders WHERE account_id = ? AND status IN ('open','pending') ORDER BY id DESC",
                [accountId],
                (err2, result) => {
                    if (err2) return res.status(500).json({ message: 'Server Error' });
                    res.json(result);
                }
            );
        }
    );
};

// ─── Full Close Order ─────────────────────────────────────────────────────────
const closeOrder = (req, res) => {
    const { orderId, closePrice } = req.body;
    const userId = req.user.id;

    if (!orderId) return res.status(400).json({ message: 'Order ID is required' });

    const selectSql = `
        SELECT o.*, a.balance, a.equity, a.id as account_id
        FROM orders o
        JOIN accounts a ON o.account_id = a.id
        WHERE o.id = ? AND a.user_id = ? AND o.status = 'open'
    `;

    db.query(selectSql, [orderId, userId], (err, results) => {
        if (err || !results.length) return res.status(404).json({ message: 'Order not found or unauthorized' });

        const order          = results[0];
        const liveClose      = paperBroker.getClosePrice(order);
        const parsedPrice    = parseFloat(closePrice);
        const execClosePrice = liveClose || ((!isNaN(parsedPrice) && parsedPrice > 0) ? parsedPrice : parseFloat(order.open_price));

        const realizedProfit = calculatePnL(
            order.order_type,
            parseFloat(order.open_price),
            execClosePrice,
            parseFloat(order.lot || 0.01),
            order.symbol
        );

        const newBalance = Number(order.balance) + realizedProfit;

        const updateSql = `
            UPDATE orders
            SET status='closed', close_price=?, profit=?, close_reason='MANUAL', close_time=CURRENT_TIMESTAMP
            WHERE id=? AND status='open'
        `;

        db.query(updateSql, [execClosePrice, realizedProfit, orderId], (err2, upd) => {
            if (err2)              return res.status(500).json({ message: 'Failed to close order' });
            if (!upd.affectedRows) return res.status(400).json({ message: 'Order already closed or not found' });

            db.query(
                'UPDATE accounts SET balance=?, equity=? WHERE id=?',
                [newBalance, newBalance, order.account_id],
                (err3) => {
                    if (err3) console.error('Balance update error:', err3);
                    res.json({ message: 'Order closed successfully', profit: realizedProfit, newBalance });
                }
            );
        });
    });
};

// ─── Partial Close ────────────────────────────────────────────────────────────
const partialClose = (req, res) => {
    const { orderId, closeVolume, closePrice } = req.body;
    const userId   = req.user.id;

    if (!orderId) return res.status(400).json({ message: 'Order ID is required' });

    const closeLot = parseFloat(closeVolume);
    if (isNaN(closeLot) || closeLot <= 0) return res.status(400).json({ message: 'Invalid close volume' });

    const selectSql = `
        SELECT o.*, a.balance, a.equity, a.id as account_id
        FROM orders o
        JOIN accounts a ON o.account_id = a.id
        WHERE o.id = ? AND a.user_id = ? AND o.status = 'open'
    `;

    db.query(selectSql, [orderId, userId], (err, results) => {
        if (err || !results.length) return res.status(404).json({ message: 'Order not found or unauthorized' });

        const order      = results[0];
        const currentLot = parseFloat(order.lot);

        if (closeLot > currentLot + 0.0001) {
            return res.status(400).json({
                message: `Cannot close ${closeLot} lots — position only has ${currentLot} lots`
            });
        }

        const parsedPrice    = parseFloat(closePrice);
        const liveClose      = paperBroker.getClosePrice(order);
        const execClosePrice = liveClose || ((!isNaN(parsedPrice) && parsedPrice > 0) ? parsedPrice : parseFloat(order.open_price));
        const remainingLot   = parseFloat((currentLot - closeLot).toFixed(8));

        const realizedProfit = calculatePnL(
            order.order_type,
            parseFloat(order.open_price),
            execClosePrice,
            Math.min(closeLot, currentLot),
            order.symbol
        );

        const newBalance = Number(order.balance) + realizedProfit;

        if (remainingLot <= 0) {
            db.query(
                "UPDATE orders SET status='closed', close_price=?, profit=?, close_reason='PARTIAL_CLOSE', close_time=CURRENT_TIMESTAMP WHERE id=? AND status='open'",
                [execClosePrice, realizedProfit, orderId],
                (err2) => {
                    if (err2) return res.status(500).json({ message: 'Failed to close order' });
                    db.query('UPDATE accounts SET balance=?, equity=? WHERE id=?',
                        [newBalance, newBalance, order.account_id], (err3) => {
                            if (err3) console.error('Balance update error:', err3);
                            res.json({ message: 'Position fully closed', profit: realizedProfit, newBalance, remainingLot: 0 });
                        });
                }
            );
        } else {
            const insertSql = `
                INSERT INTO orders
                    (account_id, order_type, symbol, lot, open_price, close_price,
                     stop_loss, take_profit, status, profit, close_reason, close_time)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'closed', ?, 'PARTIAL_CLOSE', CURRENT_TIMESTAMP)
            `;
            db.query(insertSql, [
                order.account_id, order.order_type, order.symbol, closeLot,
                order.open_price, execClosePrice, order.stop_loss, order.take_profit, realizedProfit
            ], (err2) => {
                if (err2) return res.status(500).json({ message: 'Failed to record partial close' });
                db.query('UPDATE orders SET lot=? WHERE id=?', [remainingLot, orderId], (err3) => {
                    if (err3) return res.status(500).json({ message: 'Failed to update remaining lot' });
                    db.query('UPDATE accounts SET balance=?, equity=? WHERE id=?',
                        [newBalance, newBalance, order.account_id], (err4) => {
                            if (err4) console.error('Balance update error:', err4);
                            res.json({
                                message: `Partially closed ${closeLot} lots. ${remainingLot} lots remaining.`,
                                profit: realizedProfit, newBalance, remainingLot
                            });
                        });
                });
            });
        }
    });
};

// ─── Update SL / TP ───────────────────────────────────────────────────────────
const updateOrder = (req, res) => {
    const { orderId, stopLoss, takeProfit } = req.body;
    const userId = req.user.id;

    db.query(
        `UPDATE orders o
         JOIN accounts a ON o.account_id = a.id
         SET o.stop_loss=?, o.take_profit=?
         WHERE o.id=? AND a.user_id=? AND o.status IN ('open','pending')`,
        [stopLoss || null, takeProfit || null, orderId, userId],
        (err, result) => {
            if (err)                    return res.status(500).json({ message: 'Failed to update order' });
            if (!result.affectedRows)   return res.status(403).json({ message: 'Order not found or unauthorized' });
            res.json({ message: 'Order parameters updated successfully' });
        }
    );
};

// ─── Margin Query Endpoint ────────────────────────────────────────────────────
/**
 * GET /api/order/margin?symbol=XAUUSD&lot=0.10&price=2400&accountId=1
 * Returns required margin + symbol trading rules for the client-side risk calculator.
 * No DB write; read-only.
 */
const getMarginInfo = (req, res) => {
    const symbol    = (req.query.symbol || 'XAUUSD').toUpperCase();
    const lot       = parseFloat(req.query.lot   || 0.01);
    const price     = parseFloat(req.query.price || 0);
    const accountId = req.query.accountId;
    const userId    = req.user.id;

    const cfg = getSymbolConfig(symbol);
    if (!cfg) return res.status(400).json({ message: `Unknown symbol: ${symbol}` });

    const fetchMargin = (leverage, balance, equity, openOrders) => {
        const usedMargin   = calcUsedMargin(openOrders, leverage);
        const freeMargin   = equity - usedMargin;
        const reqMargin    = (price > 0 && lot > 0) ? calcRequiredMargin(symbol, lot, price, leverage) : 0;
        const marginLevel  = usedMargin > 0 ? ((equity / usedMargin) * 100) : null;
        const lotErr       = validateLot(symbol, lot);
        const sessionCheck = checkSession(symbol);

        res.json({
            symbol,
            lot,
            price,
            leverage:          `1:${leverage}`,
            requiredMargin:    reqMargin,
            usedMargin,
            freeMargin,
            balance,
            equity,
            marginLevel:       marginLevel !== null ? parseFloat(marginLevel.toFixed(2)) : null,
            lotError:          lotErr,
            sessionOk:         sessionCheck.ok,
            sessionMessage:    sessionCheck.message || null,
            // Symbol trading rules for client display
            rules: {
                minLot:       cfg.minLot,
                maxLot:       cfg.maxLot,
                lotStep:      cfg.lotStep,
                contractSize: cfg.contractSize,
                tickSize:     cfg.tickSize,
                tickValue:    cfg.tickValue,
                digits:       cfg.digits,
                currency:     cfg.currency,
                category:     cfg.category,
            },
        });
    };

    if (accountId) {
        db.query(
            'SELECT * FROM accounts WHERE id=? AND user_id=?',
            [accountId, userId],
            (err, accounts) => {
                if (err || !accounts.length) {
                    // Fall back to defaults without account data
                    return fetchMargin(100, 0, 0, []);
                }
                const account  = accounts[0];
                const leverage = parseInt((account.leverage || '1:100').replace('1:', '') || 100);
                const balance  = parseFloat(account.balance || 0);
                const equity   = parseFloat(account.equity  || balance);

                db.query(
                    "SELECT * FROM orders WHERE account_id=? AND status='open'",
                    [accountId],
                    (err2, openOrders) => {
                        fetchMargin(leverage, balance, equity, err2 ? [] : openOrders);
                    }
                );
            }
        );
    } else {
        fetchMargin(100, 0, 0, []);
    }
};

// ─── Order History ────────────────────────────────────────────────────────────
const getOrderHistory = (req, res) => {
    const accountId = req.params.accountId;
    const userId    = req.user.id;

    db.query(
        `SELECT o.* FROM orders o JOIN accounts a ON o.account_id=a.id
         WHERE o.account_id=? AND a.user_id=? AND o.status='closed' ORDER BY o.id DESC`,
        [accountId, userId],
        (err, results) => {
            if (err) return res.status(500).json({ message: 'Server Error' });
            res.json(results);
        }
    );
};

// ─── Cancel Pending Order ─────────────────────────────────────────────────────
const cancelOrder = (req, res) => {
    const { orderId } = req.body;
    const userId      = req.user.id;

    db.query(
        `UPDATE orders o JOIN accounts a ON o.account_id=a.id
         SET o.status='cancelled'
         WHERE o.id=? AND a.user_id=? AND o.status='pending'`,
        [orderId, userId],
        (err, result) => {
            if (err || !result.affectedRows) {
                return res.status(400).json({ message: 'Failed to cancel pending order' });
            }
            res.json({ message: 'Pending order cancelled successfully' });
        }
    );
};

module.exports = {
    createOrder,
    getOrders,
    closeOrder,
    partialClose,
    updateOrder,
    cancelOrder,
    getOrderHistory,
    getMarginInfo,
};