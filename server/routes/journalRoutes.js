const express = require("express");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const authMiddleware = require("../middleware/authMiddleware");
const router = express.Router();

const {
    getJournalEntries,
    createJournalEntry,
    uploadJournalImages,
    deleteJournalEntry,
    updateScreenshots,
    deleteScreenshot,
    getJournalStats
} = require("../controllers/journalController");

// Setup upload destination directory
const uploadDir = path.join(__dirname, "../uploads/journal");
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
        const ext = path.extname(file.originalname) || ".png";
        cb(null, "journal-" + uniqueSuffix + ext);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 }
});

router.use(authMiddleware);

// Specific routes first — must come before parameterised /:id routes
router.get("/stats",                        getJournalStats);
router.post("/upload",                       upload.array("images", 10), uploadJournalImages);
router.delete("/screenshots/:screenshotId", deleteScreenshot);

// General CRUD
router.get("/",                             getJournalEntries);
router.post("/create",                      createJournalEntry);
router.put("/:id/screenshots",              updateScreenshots);
router.delete("/:id",                       deleteJournalEntry);

module.exports = router;
