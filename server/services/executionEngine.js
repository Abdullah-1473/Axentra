/**
 * AXENTRA - Server-Side Trade Execution Engine
 * Evaluates pending orders and SL/TP triggers against live streaming market quotes.
 * Performs ALL financial calculations server-side for absolute security.
 */

const db = require('../config/db');
const marketDataService = require('./marketDataService');
const paperBroker = require('./paperBroker');

function calculatePnL(orderType, openPrice, closePrice, lot, symbol) {
    return paperBroker.calculatePnL(orderType, openPrice, closePrice, lot, symbol);
}

class ExecutionEngine {
    constructor() {
        this.isRunning = false;
        this.timer = null;
        this.processing = false; // Prevent overlapping execution cycles
    }

    start() {
        if (this.isRunning) return;
        this.isRunning = true;
        this.timer = setInterval(() => this.processExecutionCycle(), 500);
        console.log("⚡ AXENTRA Automated Execution Engine Started (Pending Orders & SL/TP Monitor)");
    }

    stop() {
        if (this.timer) clearInterval(this.timer);
        this.isRunning = false;
    }

    async processExecutionCycle() {
        if (this.processing) return; // Skip if previous cycle still running
        this.processing = true;

        const quotes = marketDataService.getQuotes();

        // 1. Process Pending Orders → Convert to Open Positions
        const pendingSql = `
            SELECT o.*, a.balance, a.user_id
            FROM orders o
            JOIN accounts a ON o.account_id = a.id
            WHERE o.status = 'pending'
        `;

        db.query(pendingSql, (err, pendingOrders) => {
            if (!err && pendingOrders && pendingOrders.length > 0) {
                pendingOrders.forEach(order => {
                    const quote = quotes[order.symbol];
                    if (!quote) return;

                    const orderType = (order.order_type || '').toLowerCase();
                    const triggerPrice = Number(order.trigger_price || order.open_price);
                    let isTriggered = false;
                    let fillPrice = triggerPrice;

                    if (orderType === 'buy_limit' && quote.ask <= triggerPrice) {
                        isTriggered = true;
                        fillPrice = quote.ask;
                    } else if (orderType === 'buy_stop' && quote.ask >= triggerPrice) {
                        isTriggered = true;
                        fillPrice = quote.ask;
                    } else if (orderType === 'sell_limit' && quote.bid >= triggerPrice) {
                        isTriggered = true;
                        fillPrice = quote.bid;
                    } else if (orderType === 'sell_stop' && quote.bid <= triggerPrice) {
                        isTriggered = true;
                        fillPrice = quote.bid;
                    }

                    if (isTriggered) {
                        const execType = orderType.includes('buy') ? 'buy' : 'sell';
                        const updateSql = `
                            UPDATE orders
                            SET status = 'open', order_type = ?, open_price = ?
                            WHERE id = ? AND status = 'pending'
                        `;
                        db.query(updateSql, [execType, fillPrice, order.id], (err) => {
                            if (!err) {
                                console.log(`[EXECUTION ENGINE] Pending Order #${order.id} triggered -> Converted to ${execType.toUpperCase()} at ${fillPrice}`);
                            }
                        });
                    }
                });
            }

            // 2. Process Open Orders Stop Loss & Take Profit
            const openSql = `
                SELECT o.*, a.balance, a.equity, a.id as acc_id
                FROM orders o
                JOIN accounts a ON o.account_id = a.id
                WHERE o.status = 'open'
            `;

            db.query(openSql, (err, openOrders) => {
                this.processing = false;
                if (err || !openOrders || openOrders.length === 0) return;

                openOrders.forEach(order => {
                    const quote = quotes[order.symbol];
                    if (!quote) return;

                    const isBuy = (order.order_type || '').toLowerCase() === 'buy';
                    const sl = order.stop_loss ? Number(order.stop_loss) : null;
                    const tp = order.take_profit ? Number(order.take_profit) : null;

                    let shouldClose = false;
                    let closePrice = 0;
                    let closeReason = '';

                    if (isBuy) {
                        if (sl && quote.bid <= sl) {
                            shouldClose = true;
                            closePrice = sl;
                            closeReason = 'SL';
                        } else if (tp && quote.bid >= tp) {
                            shouldClose = true;
                            closePrice = tp;
                            closeReason = 'TP';
                        }
                    } else {
                        if (sl && quote.ask >= sl) {
                            shouldClose = true;
                            closePrice = sl;
                            closeReason = 'SL';
                        } else if (tp && quote.ask <= tp) {
                            shouldClose = true;
                            closePrice = tp;
                            closeReason = 'TP';
                        }
                    }

                    if (shouldClose) {
                        // Server-side P/L calculation
                        const realizedProfit = calculatePnL(
                            order.order_type,
                            Number(order.open_price),
                            closePrice,
                            Number(order.lot || 0.01),
                            order.symbol
                        );

                        const newBalance = Number(order.balance) + realizedProfit;

                        const closeOrderSql = `
                            UPDATE orders
                            SET status = 'closed', close_price = ?, profit = ?, close_reason = ?, close_time = CURRENT_TIMESTAMP
                            WHERE id = ? AND status = 'open'
                        `;

                        db.query(closeOrderSql, [closePrice, realizedProfit, closeReason, order.id], (err, result) => {
                            if (!err && result.affectedRows > 0) {
                                // Update Account Balance & Equity
                                db.query(
                                    "UPDATE accounts SET balance = ?, equity = ? WHERE id = ?",
                                    [newBalance, newBalance, order.acc_id]
                                );
                                console.log(`[EXECUTION ENGINE] Order #${order.id} closed by ${closeReason} at ${closePrice}. Realized P/L: $${realizedProfit.toFixed(2)}`);
                            }
                        });
                    }
                });
            });
        });
    }
}

module.exports = new ExecutionEngine();
