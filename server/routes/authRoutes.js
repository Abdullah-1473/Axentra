const express = require("express");
console.log("AUTH ROUTES LOADED");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const { register, login, getProfile, updateProfile, changePassword } = require("../controllers/authController");

router.post("/register", register);
router.post("/login", (req, res) => {
    console.log("LOGIN ROUTE HIT");
    login(req, res);
});

router.get("/profile", authMiddleware, getProfile);
router.put("/profile", authMiddleware, updateProfile);
router.put("/change-password", authMiddleware, changePassword);

module.exports = router;