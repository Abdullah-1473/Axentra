const express = require('express');
const router  = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const { getAnalytics } = require('../controllers/analyticsController');

router.use(authMiddleware);

// GET /api/analytics?accountId=5        — single account
// GET /api/analytics?accountId=combined — aggregate all demo accounts for the user
router.get('/', getAnalytics);

module.exports = router;