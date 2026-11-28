const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const router = express.Router();

const {
    createOrder,
    getOrders,
    closeOrder,
    partialClose,
    updateOrder,
    cancelOrder,
    getOrderHistory,
    getMarginInfo,
} = require("../controllers/ordercontroller");

router.use(authMiddleware);

router.post("/create", createOrder);
router.get("/margin", getMarginInfo);          // risk calculator — must be before /:accountId
router.get("/history/:accountId", getOrderHistory);
router.get("/:accountId", getOrders);
router.post("/close", closeOrder);
router.post("/partial-close", partialClose);
router.post("/update", updateOrder);
router.post("/cancel", cancelOrder);

module.exports = router;