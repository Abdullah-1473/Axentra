const authMiddleware = require("../middleware/authMiddleware");
const express = require("express");
const router = express.Router();

router.use(authMiddleware);

const {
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
} = require("../controllers/accountcontroller");

router.post("/demo/create", createDemoAccount);
router.get("/demo", getDemoAccounts);
router.put("/demo/:id/balance", updateDemoBalance);
router.put("/demo/:id/leverage", updateDemoLeverage);
router.put("/:id/name", updateAccountName);
router.get("/real", getRealAccounts);
router.post("/real/create", createRealAccount);
router.get("/summary", getAccountSummary);
router.get("/:id/chart-state", getAccountChartState);
router.post("/:id/chart-state", saveAccountChartState);
router.get("/:id", getAccountById);

module.exports = router;