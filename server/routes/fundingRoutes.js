const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const router = express.Router();

const {
    processDeposit,
    processInternalTransfer,
    getTransactionHistory
} = require("../controllers/fundingController");

router.use(authMiddleware);

router.post("/deposit", processDeposit);
router.post("/transfer", processInternalTransfer);
router.get("/history", getTransactionHistory);

module.exports = router;
