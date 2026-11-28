/**
 * AXENTRA — Paper Execution Broker Adapter
 * Abstract execution boundary for demo/paper trading execution.
 * Decouples market execution pricing and P/L calculations from core controllers & engines.
 */

const marketDataService = require('./marketDataService');
const { getSymbolConfig } = require('../config/symbolConfig');

/**
 * Get contract size for a symbol from symbolConfig with reliable fallback.
 * Fixes contract size bugs (e.g., indices like GER40/UK100/SPX500 returning 100 instead of 1).
 */
function getContractSize(symbol) {
    const cfg = getSymbolConfig(symbol);
    if (cfg && typeof cfg.contractSize === 'number') {
        return cfg.contractSize;
    }
    const sym = (symbol || '').toUpperCase();
    if (sym.includes('XAU') || sym.includes('XAG')) return 100;
    if (sym.includes('BTC') || sym.includes('ETH')) return 1;
    // Default forex contract size
    return 100000;
}

/**
 * Get market execution price for an order opening based on live quotes.
 * BUY -> ASK, SELL -> BID.
 * Returns null if no live quote is available.
 */
function getExecutionPrice(symbol, orderType) {
    const quote = marketDataService.getQuote(symbol);
    if (!quote) return null;

    const side = (orderType || '').toLowerCase();
    if (side === 'buy') {
        return quote.ask || quote.price || null;
    } else if (side === 'sell') {
        return quote.bid || quote.price || null;
    }
    return quote.price || null;
}

/**
 * Get market execution price for closing an existing order.
 * BUY order closed -> BID price.
 * SELL order closed -> ASK price.
 * Returns null if no live quote is available.
 */
function getClosePrice(order) {
    if (!order || !order.symbol) return null;
    const quote = marketDataService.getQuote(order.symbol);
    if (!quote) return null;

    const side = (order.order_type || '').toLowerCase();
    if (side === 'buy') {
        return quote.bid || quote.price || null;
    } else if (side === 'sell') {
        return quote.ask || quote.price || null;
    }
    return quote.price || null;
}

/**
 * Get current spread for a symbol.
 */
function getSpread(symbol) {
    const quote = marketDataService.getQuote(symbol);
    if (!quote || quote.bid == null || quote.ask == null) return 0;
    return parseFloat((quote.ask - quote.bid).toFixed(5));
}

/**
 * Calculate Profit/Loss for a position using the exact contract size.
 * Formula:
 * BUY:  (closePrice - openPrice) * lot * contractSize
 * SELL: (openPrice - closePrice) * lot * contractSize
 */
function calculatePnL(orderType, openPrice, closePrice, lot, symbol) {
    const cs = getContractSize(symbol);
    const side = (orderType || '').toLowerCase();
    const lots = parseFloat(lot) || 0;
    const open = parseFloat(openPrice) || 0;
    const close = parseFloat(closePrice) || 0;

    if (side === 'buy') {
        return (close - open) * lots * cs;
    } else if (side === 'sell') {
        return (open - close) * lots * cs;
    }
    return 0;
}

module.exports = {
    getContractSize,
    getExecutionPrice,
    getClosePrice,
    getSpread,
    calculatePnL,
};
