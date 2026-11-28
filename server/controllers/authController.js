const jwt = require("jsonwebtoken");
const db = require("../config/db");
const bcrypt = require("bcrypt");

const register = async (req, res) => {

    const { firstName, lastName, email, password } = req.body;
    const hashedPassword = await bcrypt.hash(password, 10);
    const sql = `
        INSERT INTO users (first_name, last_name, email, password)
        VALUES (?, ?, ?, ?)
    `;

    db.query(sql, [firstName, lastName, email, hashedPassword], (err, result) => {

        if (err) {

    if (err.code === "ER_DUP_ENTRY") {
        return res.status(400).json({
            message: "Email already exists!"
        });
    }

    console.log(err);

    return res.status(500).json({
        message: "Registration Failed"
    });
}

        res.json({
            message: "Registration Successful"
        });

    });
};


const login = (req, res) => {

    const { email, password } = req.body;

    const sql = "SELECT * FROM users WHERE email = ?";

db.query(sql, [email], (err, result) => {

    if (err) {
        return res.status(500).json({
            message: "Server Error"
        });
    }

    if (result.length === 0) {
        return res.status(404).json({
            message: "Email not found"
        });
    }

    bcrypt.compare(password, result[0].password, (err, isMatch) => {

    if (!isMatch) {
        return res.status(401).json({
            message: "Invalid Password"
        });
    }

   const token = jwt.sign(
    {
        id: result[0].id,
        email: result[0].email
    },
    process.env.JWT_SECRET,
    {
        expiresIn: "1d"
    }
);
console.log("LOGIN RESPONSE:", {
    message: "Login Successful",
    token: token,
    user: {
        id: result[0].id,
        firstName: result[0].first_name,
        lastName: result[0].last_name,
        email: result[0].email
    }
});
console.log("SENDING LOGIN RESPONSE");
res.json({
    message: "Login Successful",
    token: token,
    user: {
        id: result[0].id,
        firstName: result[0].first_name,
        lastName: result[0].last_name,
        email: result[0].email
    }
});

});

});

};

const getProfile = (req, res) => {
    const userId = req.user.id;
    const sql = "SELECT id, first_name, last_name, email FROM users WHERE id = ?";
    db.query(sql, [userId], (err, result) => {
        if (err) {
            console.error("Error fetching profile:", err);
            return res.status(500).json({ message: "Server error fetching profile." });
        }
        if (result.length === 0) {
            return res.status(404).json({ message: "User not found." });
        }
        const user = result[0];
        res.json({
            user: {
                id: user.id,
                firstName: user.first_name,
                lastName: user.last_name,
                email: user.email
            }
        });
    });
};

const updateProfile = (req, res) => {
    const userId = req.user.id;
    const { firstName, lastName } = req.body;

    if (!firstName || !firstName.trim()) {
        return res.status(400).json({ message: "First name is required." });
    }

    const trimmedFn = firstName.trim();
    const trimmedLn = (lastName || "").trim();

    const sql = "UPDATE users SET first_name = ?, last_name = ? WHERE id = ?";
    db.query(sql, [trimmedFn, trimmedLn, userId], (err, result) => {
        if (err) {
            console.error("Error updating profile:", err);
            return res.status(500).json({ message: "Failed to update profile." });
        }

        const selectSql = "SELECT id, first_name, last_name, email FROM users WHERE id = ?";
        db.query(selectSql, [userId], (selectErr, selectResult) => {
            if (selectErr || selectResult.length === 0) {
                return res.json({
                    message: "Profile updated successfully",
                    user: { id: userId, firstName: trimmedFn, lastName: trimmedLn, email: req.user.email }
                });
            }

            const updated = selectResult[0];
            res.json({
                message: "Profile updated successfully",
                user: {
                    id: updated.id,
                    firstName: updated.first_name,
                    lastName: updated.last_name,
                    email: updated.email
                }
            });
        });
    });
};

const changePassword = async (req, res) => {
    const userId = req.user.id;
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
        return res.status(400).json({ message: "Both current and new password are required." });
    }

    if (newPassword.length < 6) {
        return res.status(400).json({ message: "New password must be at least 6 characters long." });
    }

    const sql = "SELECT password FROM users WHERE id = ?";
    db.query(sql, [userId], async (err, result) => {
        if (err) {
            console.error("Error querying user password:", err);
            return res.status(500).json({ message: "Server error." });
        }

        if (result.length === 0) {
            return res.status(404).json({ message: "User not found." });
        }

        const currentHash = result[0].password;
        const isMatch = await bcrypt.compare(currentPassword, currentHash);

        if (!isMatch) {
            return res.status(400).json({ message: "Incorrect current password." });
        }

        const newHashedPassword = await bcrypt.hash(newPassword, 10);
        const updateSql = "UPDATE users SET password = ? WHERE id = ?";

        db.query(updateSql, [newHashedPassword, userId], (updateErr, updateResult) => {
            if (updateErr) {
                console.error("Error updating password:", updateErr);
                return res.status(500).json({ message: "Failed to update password." });
            }

            res.json({ message: "Password updated successfully" });
        });
    });
};

module.exports = {
    register,
    login,
    getProfile,
    updateProfile,
    changePassword
};