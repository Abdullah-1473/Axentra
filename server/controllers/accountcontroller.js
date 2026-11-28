const db = require("../config/db");

// Create Demo Account — accepts name, balance (max $10,000), leverage
const createDemoAccount = (req, res) => {

    const userId = req.user.id;
    const { name, balance, leverage } = req.body;

    // Validate balance
    const initialBalance = parseFloat(balance);
    if (isNaN(initialBalance) || initialBalance <= 0) {
        return res.status(400).json({ message: "Initial balance must be a positive number." });
    }
    if (initialBalance > 10000) {
        return res.status(400).json({ message: "Maximum allowed demo balance is $10,000." });
    }

    // Validate leverage
    const allowedLeverages = ['1:50', '1:100', '1:200', '1:500'];
    const selectedLeverage = leverage || '1:100';
    if (!allowedLeverages.includes(selectedLeverage)) {
        return res.status(400).json({ message: "Invalid leverage. Allowed: 1:50, 1:100, 1:200, 1:500" });
    }

    // Validate name
    const accountName = (name || 'Demo Trading Account').trim().substring(0, 100);

    const accountNumber = Math.floor(100000 + Math.random() * 900000);

    const sql = `
        INSERT INTO accounts
        (
            user_id,
            account_number,
            account_type,
            balance,
            equity,
            leverage,
            currency,
            status,
            name
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    db.query(
        sql,
        [
            userId,
            accountNumber,
            "demo",
            initialBalance,
            initialBalance,
            selectedLeverage,
            "USD",
            "active",
            accountName
        ],
        (err, result) => {

            if (err) {
                console.log(err);

                return res.status(500).json({
                    message: "Failed to create demo account"
                });
            }

            res.json({
                message: "Demo account created successfully",
                accountId: result.insertId,
                accountNumber: accountNumber,
                name: accountName,
                balance: initialBalance,
                leverage: selectedLeverage
            });

        }
    );

};

const createRealAccount = (req, res) => {

   const userId = req.user.id;
   const { name, leverage } = req.body;

    const accountNumber = Math.floor(100000 + Math.random() * 900000);
    const accountName = (name || 'Real Trading Account').trim().substring(0, 100);
    const selectedLeverage = leverage || '1:100';

    const sql = `
        INSERT INTO accounts
        (
            user_id,
            account_number,
            account_type,
            balance,
            equity,
            leverage,
            currency,
            status,
            name
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    db.query(
        sql,
        [
            userId,
            accountNumber,
            "real",
            0,
            0,
            selectedLeverage,
            "USD",
            "active",
            accountName
        ],
        (err) => {

            if (err) {

                return res.status(500).json({
                    message: "Failed to create real account"
                });

            }

            res.json({
                message: "Real account created successfully"
            });

        }
    );

};

// Get Demo Accounts
const getDemoAccounts = (req, res) => {

    const userId = req.user.id;

    const sql = `
        SELECT *
        FROM accounts
        WHERE user_id = ?
        AND account_type = 'demo'
        ORDER BY id DESC
    `;

    db.query(sql, [userId], (err, result) => {

        if (err) {
            return res.status(500).json({
                message: "Server Error"
            });
        }

        res.json(result);

    });

};

const getRealAccounts = (req, res) => {

    const userId = req.user.id;

    const sql = `
        SELECT *
        FROM accounts
        WHERE user_id = ?
        AND account_type = 'real'
        ORDER BY id DESC
    `;

    db.query(sql, [userId], (err, result) => {

        if (err) {
            return res.status(500).json({
                message: "Server Error"
            });
        }

        res.json(result);

    });

};

const getAccountById = (req, res) => {

    const userId = req.user.id;
    const accountId = req.params.id;

    const sql = `
        SELECT *
        FROM accounts
        WHERE id = ?
        AND user_id = ?
    `;

    db.query(sql, [accountId, userId], (err, result) => {

        if (err) {
            return res.status(500).json({
                message: "Server Error"
            });
        }

        if (result.length === 0) {
            return res.status(404).json({
                message: "Account not found"
            });
        }

        res.json(result[0]);

    });

};

const getAccountSummary = (req, res) => {

    const userId = req.user.id;

    const sql = `
        SELECT
            COUNT(*) AS totalAccounts,
            SUM(balance) AS totalBalance,
            SUM(equity) AS totalEquity,
            SUM(CASE WHEN account_type='demo' THEN 1 ELSE 0 END) AS demoAccounts,
            SUM(CASE WHEN account_type='real' THEN 1 ELSE 0 END) AS realAccounts
        FROM accounts
        WHERE user_id = ?
    `;

    db.query(sql, [userId], (err, result) => {

        if (err) {
            return res.status(500).json({
                message: "Server Error"
            });
        }

        res.json({
            totalAccounts: result[0].totalAccounts || 0,
            totalBalance: result[0].totalBalance || 0,
            totalEquity: result[0].totalEquity || 0,
            demoAccounts: result[0].demoAccounts || 0,
            realAccounts: result[0].realAccounts || 0
        });

    });

};

// Edit Demo Account Balance — max $10,000, rejects 0 or negative
const updateDemoBalance = (req, res) => {
    const userId = req.user.id;
    const accountId = req.params.id;
    const { balance } = req.body;

    const newBal = parseFloat(balance);
    if (isNaN(newBal) || newBal <= 0) {
        return res.status(400).json({ message: "Balance must be a positive number greater than zero." });
    }
    if (newBal > 10000) {
        return res.status(400).json({ message: "Maximum allowed demo balance is $10,000." });
    }

    const sql = `
        UPDATE accounts
        SET balance = ?, equity = ?
        WHERE id = ? AND user_id = ? AND account_type = 'demo'
    `;

    db.query(sql, [newBal, newBal, accountId, userId], (err, result) => {
        if (err) return res.status(500).json({ message: "Failed to update demo balance" });
        if (result.affectedRows === 0) return res.status(403).json({ message: "Unauthorized or account not found" });

        res.json({ message: "Demo balance updated successfully", balance: newBal });
    });
};

// Edit Demo Account Leverage
const updateDemoLeverage = (req, res) => {
    const userId = req.user.id;
    const accountId = req.params.id;
    const { leverage } = req.body;

    const allowedLeverages = ['1:50', '1:100', '1:200', '1:500'];
    if (!leverage || !allowedLeverages.includes(leverage)) {
        return res.status(400).json({ message: "Invalid leverage. Allowed: 1:50, 1:100, 1:200, 1:500" });
    }

    const sql = `
        UPDATE accounts
        SET leverage = ?
        WHERE id = ? AND user_id = ? AND account_type = 'demo'
    `;

    db.query(sql, [leverage, accountId, userId], (err, result) => {
        if (err) return res.status(500).json({ message: "Failed to update leverage" });
        if (result.affectedRows === 0) return res.status(403).json({ message: "Unauthorized or account not found" });

        res.json({ message: "Demo leverage updated successfully", leverage });
    });
};

// Edit Account Custom Name (Demo & Real)
const updateAccountName = (req, res) => {
    const userId = req.user.id;
    const accountId = req.params.id;
    const { name } = req.body;

    if (!name || !name.trim()) {
        return res.status(400).json({ message: "Account name cannot be empty." });
    }

    const cleanName = name.trim().substring(0, 100);

    const sql = `
        UPDATE accounts
        SET name = ?
        WHERE id = ? AND user_id = ?
    `;

    db.query(sql, [cleanName, accountId, userId], (err, result) => {
        if (err) return res.status(500).json({ message: "Failed to update account name" });
        if (result.affectedRows === 0) return res.status(403).json({ message: "Unauthorized or account not found" });

        res.json({ message: "Account name updated successfully", name: cleanName });
    });
};

// Get Account Chart State — returns the last-used symbol's state if no symbol param,
// or the specific symbol's state when ?symbol=XAUUSD is passed.
const getAccountChartState = (req, res) => {
    const userId    = req.user.id;
    const accountId = req.params.id;
    const symbol    = req.query.symbol || null;

    // Verify account ownership
    db.query("SELECT id FROM accounts WHERE id = ? AND user_id = ?", [accountId, userId], (err, accs) => {
        if (err || accs.length === 0) return res.status(403).json({ message: "Unauthorized account" });

        if (symbol) {
            // Fetch state for a specific symbol
            db.query(
                "SELECT * FROM account_chart_states WHERE account_id = ? AND symbol = ?",
                [accountId, symbol],
                (err, result) => {
                    if (err) return res.status(500).json({ message: "Server error" });
                    if (result.length === 0) {
                        return res.json({ symbol, timeframe: '5m', chart_style: 1, studies: '[]', drawings: '[]' });
                    }
                    res.json(result[0]);
                }
            );
        } else {
            // No symbol specified — return the most recently updated row (last-used symbol)
            db.query(
                "SELECT * FROM account_chart_states WHERE account_id = ? ORDER BY updated_at DESC LIMIT 1",
                [accountId],
                (err, result) => {
                    if (err) return res.status(500).json({ message: "Server error" });
                    if (result.length === 0) {
                        return res.json({ symbol: 'XAUUSD', timeframe: '5m', chart_style: 1, studies: '[]', drawings: '[]' });
                    }
                    res.json(result[0]);
                }
            );
        }
    });
};

// Save Account Chart State — upserts per (account_id, symbol)
const saveAccountChartState = (req, res) => {
    const userId    = req.user.id;
    const accountId = req.params.id;
    const { symbol, timeframe, chart_style, studies, indicators, drawings } = req.body;

    // Verify account ownership
    db.query("SELECT id FROM accounts WHERE id = ? AND user_id = ?", [accountId, userId], (err, accs) => {
        if (err || accs.length === 0) return res.status(403).json({ message: "Unauthorized account" });

        // Accept 'studies' or legacy 'indicators' field
        const studiesVal = studies !== undefined ? studies : (indicators !== undefined ? indicators : []);

        const sql = `
            INSERT INTO account_chart_states (account_id, symbol, timeframe, chart_style, studies, drawings)
            VALUES (?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                timeframe   = VALUES(timeframe),
                chart_style = VALUES(chart_style),
                studies     = VALUES(studies),
                drawings    = VALUES(drawings)
        `;

        db.query(sql, [
            accountId,
            symbol      || 'XAUUSD',
            timeframe   || '5m',
            chart_style !== undefined ? parseInt(chart_style) || 1 : 1,
            typeof studiesVal === 'string' ? studiesVal : JSON.stringify(studiesVal || []),
            typeof drawings   === 'string' ? drawings   : JSON.stringify(drawings   || [])
        ], (err) => {
            if (err) return res.status(500).json({ message: "Failed to save chart state" });
            res.json({ message: "Chart state saved" });
        });
    });
};

module.exports = {
    createDemoAccount,
    getDemoAccounts,
    createRealAccount,
    getRealAccounts,
    getAccountById,
    getAccountSummary,
    updateDemoBalance,
    updateDemoLeverage,
    updateAccountName,
    getAccountChartState,
    saveAccountChartState
};