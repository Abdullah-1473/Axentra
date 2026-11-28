require("dotenv").config();
const express = require("express");
const http = require("http");
const path = require("path");
const db = require("./config/db");

const authRoutes = require("./routes/authRoutes");
const accountRoutes = require("./routes/accountRoutes");
const orderRoutes = require("./routes/orderRoutes");
const journalRoutes = require("./routes/journalRoutes");
const fundingRoutes = require("./routes/fundingRoutes");
const candleRoutes = require("./routes/candleRoutes");
const analyticsRoutes = require("./routes/analyticsRoutes");

const marketDataService = require("./services/marketDataService");
const executionEngine = require("./services/executionEngine");

const app = express();
const server = http.createServer(app);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use((req, res, next) => {
    console.log(`[${new Date().toISOString().substring(11, 19)}] ${req.method} ${req.url}`);
    next();
});

const PORT = process.env.PORT || 3000;

// Static Files
app.use(express.static(path.join(__dirname, "../client")));
app.use("/uploads", express.static(path.join(__dirname, "uploads")));
app.use("/uploads", express.static(path.join(__dirname, "../client/uploads")));

// API Routes
app.use("/api/auth", authRoutes);
app.use("/api/user", authRoutes);
app.use("/api/account", accountRoutes);
app.use("/api/order", orderRoutes);
app.use("/api/journal", journalRoutes);
app.use("/api/funding", fundingRoutes);
app.use("/api/candles", candleRoutes);
app.use("/api/analytics", analyticsRoutes);

// Frontend HTML Page Routes
app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "../client/pages/login.html"));
});

app.get("/dashboard", (req, res) => {
    res.sendFile(path.join(__dirname, "../client/pages/dashboard.html"));
});

app.get("/accounts", (req, res) => {
    res.sendFile(path.join(__dirname, "../client/pages/accounts.html"));
});

app.get("/terminal", (req, res) => {
    res.sendFile(path.join(__dirname, "../client/pages/terminal.html"));
});

app.get("/journal", (req, res) => {
    res.sendFile(path.join(__dirname, "../client/pages/journal.html"));
});

app.get("/funding", (req, res) => {
    res.sendFile(path.join(__dirname, "../client/pages/funding.html"));
});

app.get("/analytics", (req, res) => {
    res.sendFile(path.join(__dirname, "../client/pages/analytics.html"));
});

app.get("/profile", (req, res) => {
    res.sendFile(path.join(__dirname, "../client/pages/profile.html"));
});

// Initialize WebSockets & Execution Engine
marketDataService.initWebSocketServer(server);
executionEngine.start();

server.listen(PORT, () => {
    console.log("🚀 AXENTRA Platform running on http://localhost:" + PORT);
});