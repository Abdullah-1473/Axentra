const db = require("../config/db");

// Helper table creator
const ensureFundingTable = () => {
    const sql = `
        CREATE TABLE IF NOT EXISTS transactions (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            account_id INT NOT NULL,
            type VARCHAR(20) NOT NULL,
            amount DECIMAL(15, 2) NOT NULL,
            method VARCHAR(50) DEFAULT 'Card',
            status VARCHAR(20) DEFAULT 'completed',
            reference_id VARCHAR(50),
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `;
    db.query(sql, (err) => {
        if (err) console.error("Error ensuring funding table:", err);
    });
};

ensureFundingTable();

// Deposit
const processDeposit = (req, res) => {
    const userId = req.user.id;
    const { accountId, amount, method } = req.body;

    if (!amount || amount <= 0) {
        return res.status(400).json({ message: "Invalid deposit amount" });
    }

    // Verify account ownership
    db.query("SELECT * FROM accounts WHERE id = ? AND user_id = ?", [accountId, userId], (err, accounts) => {
        if (err || accounts.length === 0) {
            return res.status(403).json({ message: "Account not found or unauthorized" });
        }

        const currentAcc = accounts[0];
        const newBalance = Number(currentAcc.balance) + Number(amount);
        const newEquity = Number(currentAcc.equity) + Number(amount);
        const refId = "DEP-" + Math.floor(100000 + Math.random() * 900000);

        // Update Account
        db.query(
            "UPDATE accounts SET balance = ?, equity = ? WHERE id = ?",
            [newBalance, newEquity, accountId],
            (err) => {
                if (err) return res.status(500).json({ message: "Deposit update failed" });

                // Log Transaction
                db.query(
                    "INSERT INTO transactions (user_id, account_id, type, amount, method, reference_id) VALUES (?, ?, 'deposit', ?, ?, ?)",
                    [userId, accountId, amount, method || 'Credit Card', refId],
                    () => {
                        res.json({ message: "Deposit completed successfully", newBalance });
                    }
                );
            }
        );
    });
};

// Internal Transfer
const processInternalTransfer = (req, res) => {
    const userId = req.user.id;
    const { fromAccountId, toAccountId, amount } = req.body;

    if (!amount || amount <= 0) {
        return res.status(400).json({ message: "Invalid transfer amount" });
    }

    if (fromAccountId === toAccountId) {
        return res.status(400).json({ message: "Source and destination accounts must be different" });
    }

    db.query(
        "SELECT * FROM accounts WHERE id IN (?, ?) AND user_id = ?",
        [fromAccountId, toAccountId, userId],
        (err, accounts) => {
            if (err || accounts.length < 2) {
                return res.status(400).json({ message: "Invalid account selection" });
            }

            const fromAcc = accounts.find(a => a.id == fromAccountId);
            const toAcc = accounts.find(a => a.id == toAccountId);

            if (Number(fromAcc.balance) < Number(amount)) {
                return res.status(400).json({ message: "Insufficient balance for transfer" });
            }

            const fromNewBal = Number(fromAcc.balance) - Number(amount);
            const toNewBal = Number(toAcc.balance) + Number(amount);

            db.query("UPDATE accounts SET balance = ?, equity = ? WHERE id = ?", [fromNewBal, fromNewBal, fromAccountId], () => {
                db.query("UPDATE accounts SET balance = ?, equity = ? WHERE id = ?", [toNewBal, toNewBal, toAccountId], () => {
                    const refId = "TRF-" + Math.floor(100000 + Math.random() * 900000);
                    db.query(
                        "INSERT INTO transactions (user_id, account_id, type, amount, method, reference_id) VALUES (?, ?, 'transfer', ?, 'Internal Transfer', ?)",
                        [userId, fromAccountId, amount, refId]
                    );
                    res.json({ message: "Internal transfer executed successfully" });
                });
            });
        }
    );
};

// Fetch Transaction History
const getTransactionHistory = (req, res) => {
    const userId = req.user.id;
    const sql = `
        SELECT t.*, a.account_number, a.account_type
        FROM transactions t
        JOIN accounts a ON t.account_id = a.id
        WHERE t.user_id = ?
        ORDER BY t.id DESC
    `;

    db.query(sql, [userId], (err, results) => {
        if (err) return res.status(500).json({ message: "Server Error" });
        res.json(results || []);
    });
};

module.exports = {
    processDeposit,
    processInternalTransfer,
    getTransactionHistory
};
