const db = require("../config/db");

// ── Schema bootstrap ────────────────────────────────────────────────────────

const ensureJournalTable = () => {
    db.query(`
        CREATE TABLE IF NOT EXISTS journal_entries (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            symbol VARCHAR(20) NOT NULL,
            trade_type VARCHAR(10) NOT NULL,
            entry_price DECIMAL(15, 5) NOT NULL,
            exit_price DECIMAL(15, 5),
            lot DECIMAL(10, 2) NOT NULL,
            risk_reward DECIMAL(8, 2),
            pnl DECIMAL(15, 2) DEFAULT 0,
            emotion VARCHAR(50),
            mistakes TEXT,
            lessons TEXT,
            psychology_notes TEXT,
            tags VARCHAR(255),
            image_url TEXT,
            trade_date DATETIME DEFAULT CURRENT_TIMESTAMP,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `, (err) => { if (err) console.error("Error ensuring journal table:", err); });
};

const ensureScreenshotsTable = () => {
    db.query(`
        CREATE TABLE IF NOT EXISTS journal_screenshots (
            id INT AUTO_INCREMENT PRIMARY KEY,
            journal_entry_id INT NOT NULL,
            user_id INT NOT NULL,
            image_url TEXT NOT NULL,
            caption VARCHAR(255) DEFAULT '',
            sort_order INT DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE CASCADE
        )
    `, (err) => { if (err) console.error("Error ensuring screenshots table:", err); });
};

ensureJournalTable();
// Small delay so journal table is guaranteed to exist first
setTimeout(ensureScreenshotsTable, 500);

// ── Helpers ─────────────────────────────────────────────────────────────────

/** Fetch screenshots for an array of entry IDs, returns a map id -> [shots] */
const fetchScreenshots = (entryIds, callback) => {
    if (!entryIds.length) return callback(null, {});
    const placeholders = entryIds.map(() => '?').join(',');
    db.query(
        `SELECT * FROM journal_screenshots WHERE journal_entry_id IN (${placeholders}) ORDER BY sort_order ASC, id ASC`,
        entryIds,
        (err, rows) => {
            if (err) return callback(err);
            const map = {};
            (rows || []).forEach(r => {
                if (!map[r.journal_entry_id]) map[r.journal_entry_id] = [];
                map[r.journal_entry_id].push(r);
            });
            callback(null, map);
        }
    );
};

// ── Get All Journal Entries (with screenshots) ───────────────────────────────

const getJournalEntries = (req, res) => {
    const userId = req.user.id;
    db.query(
        "SELECT * FROM journal_entries WHERE user_id = ? ORDER BY trade_date DESC",
        [userId],
        (err, entries) => {
            if (err) return res.status(500).json({ message: "Failed to fetch journal entries" });
            entries = entries || [];
            if (!entries.length) return res.json([]);

            const ids = entries.map(e => e.id);
            fetchScreenshots(ids, (err2, screenshotMap) => {
                if (err2) return res.status(500).json({ message: "Failed to fetch screenshots" });

                const result = entries.map(e => {
                    let shots = screenshotMap[e.id] || [];
                    // Back-compat: if old image_url exists and no screenshots yet, surface it
                    if (!shots.length && e.image_url) {
                        shots = [{ id: null, journal_entry_id: e.id, image_url: e.image_url, caption: '', sort_order: 0 }];
                    }
                    return { ...e, screenshots: shots };
                });
                res.json(result);
            });
        }
    );
};

// ── Create Journal Entry ─────────────────────────────────────────────────────

const uploadJournalImages = (req, res) => {
    if (!req.files || req.files.length === 0) {
        return res.status(400).json({ message: "No image files uploaded." });
    }

    const fileUrls = req.files.map(file => `/uploads/journal/${file.filename}`);
    res.json({
        message: "Images uploaded successfully",
        urls: fileUrls
    });
};

const createJournalEntry = (req, res) => {
    const userId = req.user.id;
    const {
        symbol, tradeType, entryPrice, exitPrice, lot, riskReward, pnl,
        emotion, mistakes, lessons, psychologyNotes, tags, imageUrl,
        screenshots
    } = req.body;

    const parsedEntryPrice = (entryPrice !== undefined && entryPrice !== '' && entryPrice !== null && !isNaN(entryPrice)) ? parseFloat(entryPrice) : 0;
    const parsedExitPrice  = (exitPrice !== undefined && exitPrice !== '' && exitPrice !== null && !isNaN(exitPrice)) ? parseFloat(exitPrice) : null;
    const parsedLot        = (lot !== undefined && lot !== '' && lot !== null && !isNaN(lot)) ? parseFloat(lot) : 0;
    const parsedRR         = (riskReward !== undefined && riskReward !== '' && riskReward !== null && !isNaN(riskReward)) ? parseFloat(riskReward) : 1.0;
    const parsedPnl        = (pnl !== undefined && pnl !== '' && pnl !== null && !isNaN(pnl)) ? parseFloat(pnl) : 0;

    const sql = `
        INSERT INTO journal_entries
        (user_id, symbol, trade_type, entry_price, exit_price, lot, risk_reward, pnl,
         emotion, mistakes, lessons, psychology_notes, tags, image_url)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    db.query(sql, [
        userId,
        (symbol || 'XAUUSD').trim().toUpperCase(),
        (tradeType || 'BUY').trim().toUpperCase(),
        parsedEntryPrice,
        parsedExitPrice,
        parsedLot,
        parsedRR,
        parsedPnl,
        emotion || 'Disciplined',
        mistakes || '',
        lessons || '',
        psychologyNotes || '',
        tags || '',
        imageUrl || ''
    ], (err, result) => {
        if (err) {
            console.error("Journal insert error:", err);
            return res.status(500).json({ message: "Failed to create journal entry" });
        }

        const entryId = result.insertId;

        // Insert screenshots if provided
        const shots = Array.isArray(screenshots) ? screenshots.filter(s => s && s.image_url && s.image_url.trim()) : [];
        if (!shots.length) {
            return res.json({ message: "Journal entry saved successfully", id: entryId });
        }

        const rows = shots.map((s, i) => [entryId, userId, s.image_url.trim(), (s.caption || '').trim(), s.sort_order != null ? s.sort_order : i]);
        db.query(
            "INSERT INTO journal_screenshots (journal_entry_id, user_id, image_url, caption, sort_order) VALUES ?",
            [rows],
            (err2) => {
                if (err2) console.error("Screenshot insert error:", err2);
                res.json({ message: "Journal entry saved successfully", id: entryId });
            }
        );
    });
};

// ── Delete Journal Entry (screenshots cascade via FK) ────────────────────────

const deleteJournalEntry = (req, res) => {
    const userId = req.user.id;
    const entryId = req.params.id;

    db.query("DELETE FROM journal_entries WHERE id = ? AND user_id = ?", [entryId, userId], (err) => {
        if (err) return res.status(500).json({ message: "Failed to delete journal entry" });
        res.json({ message: "Journal entry deleted successfully" });
    });
};

// ── Replace All Screenshots for an Entry ────────────────────────────────────
// PUT /api/journal/:id/screenshots
// Body: { screenshots: [{ image_url, caption, sort_order }] }

const updateScreenshots = (req, res) => {
    const userId  = req.user.id;
    const entryId = parseInt(req.params.id, 10);

    // Verify ownership
    db.query("SELECT id FROM journal_entries WHERE id = ? AND user_id = ?", [entryId, userId], (err, rows) => {
        if (err) return res.status(500).json({ message: "DB error" });
        if (!rows || !rows.length) return res.status(404).json({ message: "Entry not found" });

        const shots = Array.isArray(req.body.screenshots)
            ? req.body.screenshots.filter(s => s && s.image_url && s.image_url.trim())
            : [];

        // Delete existing then re-insert
        db.query("DELETE FROM journal_screenshots WHERE journal_entry_id = ? AND user_id = ?", [entryId, userId], (err2) => {
            if (err2) return res.status(500).json({ message: "Failed to clear screenshots" });
            if (!shots.length) return res.json({ message: "Screenshots updated", screenshots: [] });

            const rows2 = shots.map((s, i) => [entryId, userId, s.image_url.trim(), (s.caption || '').trim(), s.sort_order != null ? s.sort_order : i]);
            db.query(
                "INSERT INTO journal_screenshots (journal_entry_id, user_id, image_url, caption, sort_order) VALUES ?",
                [rows2],
                (err3) => {
                    if (err3) return res.status(500).json({ message: "Failed to save screenshots" });
                    // Return the saved list
                    db.query(
                        "SELECT * FROM journal_screenshots WHERE journal_entry_id = ? AND user_id = ? ORDER BY sort_order, id",
                        [entryId, userId],
                        (err4, saved) => {
                            if (err4) return res.status(500).json({ message: "Saved but failed to fetch" });
                            res.json({ message: "Screenshots updated", screenshots: saved || [] });
                        }
                    );
                }
            );
        });
    });
};

// ── Delete a Single Screenshot ───────────────────────────────────────────────
// DELETE /api/journal/screenshots/:screenshotId

const deleteScreenshot = (req, res) => {
    const userId       = req.user.id;
    const screenshotId = parseInt(req.params.screenshotId, 10);

    db.query("DELETE FROM journal_screenshots WHERE id = ? AND user_id = ?", [screenshotId, userId], (err, result) => {
        if (err) return res.status(500).json({ message: "Failed to delete screenshot" });
        if (!result.affectedRows) return res.status(404).json({ message: "Screenshot not found" });
        res.json({ message: "Screenshot deleted" });
    });
};

// ── Journal Stats ─────────────────────────────────────────────────────────────

const getJournalStats = (req, res) => {
    const userId = req.user.id;
    db.query(`
        SELECT 
            COUNT(*) as totalTrades,
            SUM(CASE WHEN pnl > 0 THEN 1 ELSE 0 END) as winningTrades,
            SUM(CASE WHEN pnl < 0 THEN 1 ELSE 0 END) as losingTrades,
            SUM(pnl) as netProfit,
            AVG(risk_reward) as avgRiskReward
        FROM journal_entries WHERE user_id = ?
    `, [userId], (err, results) => {
        if (err) return res.status(500).json({ message: "Failed to fetch journal statistics" });
        const stats = results[0] || {};
        const winRate = stats.totalTrades > 0 ? ((stats.winningTrades / stats.totalTrades) * 100).toFixed(1) : 0;
        res.json({
            totalTrades:    stats.totalTrades || 0,
            winningTrades:  stats.winningTrades || 0,
            losingTrades:   stats.losingTrades || 0,
            winRate:        Number(winRate),
            netProfit:      stats.netProfit || 0,
            avgRiskReward:  (Number(stats.avgRiskReward) || 0).toFixed(2)
        });
    });
};

module.exports = {
    getJournalEntries,
    createJournalEntry,
    uploadJournalImages,
    deleteJournalEntry,
    updateScreenshots,
    deleteScreenshot,
    getJournalStats
};
