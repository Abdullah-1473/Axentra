const mysql = require("mysql2");

const connection = mysql.createConnection({
    host: "localhost",
    user: "root",
    password: "",
    database: "axentra_db"
});

connection.connect((err) => {
    if (err) {
        console.log("❌ Database Connection Failed!");
        console.log(err.message || err);
    } else {
        console.log("✅ MySQL Connected Successfully!");
        initDatabaseTables();
    }
});

function initDatabaseTables() {
    // 1. Ensure 'name' column exists in accounts table
    connection.query(`
        ALTER TABLE accounts ADD COLUMN IF NOT EXISTS name VARCHAR(255) DEFAULT 'Trading Account'
    `, (err) => {
        if (err && !err.message.includes("Duplicate column")) {
            console.log("DB Migration note (accounts.name):", err.message);
        }
    });

    // 2. Ensure order columns exist in orders table
    const orderCols = [
        "ALTER TABLE orders ADD COLUMN IF NOT EXISTS trigger_price DECIMAL(18,5) DEFAULT NULL",
        "ALTER TABLE orders ADD COLUMN IF NOT EXISTS close_price DECIMAL(18,5) DEFAULT NULL",
        "ALTER TABLE orders ADD COLUMN IF NOT EXISTS profit DECIMAL(18,5) DEFAULT NULL",
        "ALTER TABLE orders ADD COLUMN IF NOT EXISTS close_reason VARCHAR(50) DEFAULT NULL",
        "ALTER TABLE orders ADD COLUMN IF NOT EXISTS close_time TIMESTAMP NULL DEFAULT NULL"
    ];

    orderCols.forEach(sql => {
        connection.query(sql, (err) => {
            if (err && !err.message.includes("Duplicate column")) {
                console.log("DB Migration note (orders):", err.message);
            }
        });
    });

    // 3. Create / migrate account_chart_states table.
    //    Keyed by (account_id, symbol) so each symbol's state is saved independently.
    //    chart_style stores the TradingView bar type (1=candles, 2=bars, 3=line, etc.).
    //    studies stores a JSON array of study/indicator names to restore on chart load.
    const chartStateSql = `
        CREATE TABLE IF NOT EXISTS account_chart_states (
            account_id  INT          NOT NULL,
            symbol      VARCHAR(20)  NOT NULL DEFAULT 'XAUUSD',
            timeframe   VARCHAR(10)  NOT NULL DEFAULT '5m',
            chart_style INT          NOT NULL DEFAULT 1,
            studies     TEXT         DEFAULT NULL,
            drawings    TEXT         DEFAULT NULL,
            updated_at  TIMESTAMP    DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (account_id, symbol)
        )
    `;
    connection.query(chartStateSql, (err) => {
        if (err) console.log("DB Migration note (chart_states):", err.message);
    });

    // Migrate existing rows: add chart_style if table already existed without it
    connection.query(`
        ALTER TABLE account_chart_states
        ADD COLUMN IF NOT EXISTS chart_style INT NOT NULL DEFAULT 1
    `, (err) => {
        if (err && !err.message.includes("Duplicate column")) {
            console.log("DB Migration note (chart_states.chart_style):", err.message);
        }
    });

    // Migrate existing rows: rename indicators -> studies if needed (rename is safe; ADD IF NOT EXISTS handles fresh installs)
    connection.query(`
        ALTER TABLE account_chart_states
        ADD COLUMN IF NOT EXISTS studies TEXT DEFAULT NULL
    `, (err) => {
        if (err && !err.message.includes("Duplicate column")) {
            console.log("DB Migration note (chart_states.studies):", err.message);
        }
    });

    // Migrate primary key from single account_id to composite (account_id, symbol).
    // We do this carefully: drop the old PK only if it still has only one column.
    connection.query(`
        SELECT COUNT(*) AS cnt
        FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME   = 'account_chart_states'
          AND CONSTRAINT_NAME = 'PRIMARY'
    `, (err, rows) => {
        if (!err && rows && rows[0].cnt === 1) {
            // Old single-column PK — migrate to composite
            connection.query(`ALTER TABLE account_chart_states DROP PRIMARY KEY`, (e2) => {
                if (!e2) {
                    connection.query(`
                        ALTER TABLE account_chart_states
                        ADD PRIMARY KEY (account_id, symbol)
                    `, (e3) => {
                        if (e3) console.log("DB Migration note (chart_states PK):", e3.message);
                    });
                }
            });
        }
    });
}

module.exports = connection;