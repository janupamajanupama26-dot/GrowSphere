
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../config/db');

const router = express.Router();

// SAVE USER SESSION
function createUserSession(req, res, user, redirect, statusCode = 200) {

    req.session.regenerate(function(err) {

        if (err) {
            console.log("Session regeneration error:", err);
            return res.status(500).json({
                message: "Session creation failed"
            });
        }

        req.session.user = user;

        req.session.save(function(saveError) {

            if (saveError) {
                console.log("Session save error:", saveError);
                return res.status(500).json({
                    message: "Session could not be saved"
                });
            }

            return res.status(statusCode).json({
                message: statusCode === 201
                    ? "Registration successful"
                    : "Login successful",
                redirect: redirect
            });

        });

    });

}


// REGISTRATION
router.post('/register', async function(req, res) {

    const { name, email, password, role, business_name } = req.body;

    if (!name || !email || !password || !role) {
        return res.status(400).json({
            message: "Please fill all required fields"
        });
    }

    if (!['business_owner', 'customer', 'both'].includes(role)) {
        return res.status(400).json({
            message: "Invalid registration role"
        });
    }

    if (password.length < 8) {
        return res.status(400).json({
            message: "Password must contain at least 8 characters"
        });
    }

    if (
        (role === 'business_owner' || role === 'both') &&
        !business_name
    ) {
        return res.status(400).json({
            message: "Business name is required"
        });
    }

    let connection;
    let transactionStarted = false;

    try {

        const hashedPassword = await bcrypt.hash(password, 10);

        connection = await db.promise().getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const [result] = await connection.query(
            `INSERT INTO users
            (name, email, password_hash, role)
            VALUES (?, ?, ?, ?)`,
            [
                name.trim(),
                email.trim().toLowerCase(),
                hashedPassword,
                role
            ]
        );

        if (role === 'business_owner' || role === 'both') {

            await connection.query(
                `INSERT INTO businesses
                (owner_id, business_name)
                VALUES (?, ?)`,
                [result.insertId, business_name.trim()]
            );

        }

        await connection.commit();
        transactionStarted = false;

        let redirect = '/customer-dashboard.html';

        if (role === 'business_owner') {
            redirect = '/business-dashboard.html';
        }
        else if (role === 'both') {
            redirect = '/both-dashboard.html';
        }

        const newUser = {
            user_id: result.insertId,
            name: name.trim(),
            email: email.trim().toLowerCase(),
            role: role
        };

        createUserSession(req, res, newUser, redirect, 201);

    }
    catch (err) {

        if (transactionStarted && connection) {
            try {
                await connection.rollback();
            }
            catch (rollbackError) {
                console.log("Rollback error:", rollbackError);
            }
        }

        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                message: "Email already registered"
            });
        }

        console.log("Registration error:", err);

        return res.status(500).json({
            message: "Registration failed"
        });

    }
    finally {
        if (connection) {
            connection.release();
        }
    }

});


// LOGIN
router.post('/login', async function(req, res) {

    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({
            message: "Enter email and password"
        });
    }

    try {

        const [users] = await db.promise().query(
            `SELECT * FROM users WHERE email = ?`,
            [email.trim().toLowerCase()]
        );

        if (users.length === 0) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        const user = users[0];

        const match = await bcrypt.compare(
            password,
            user.password_hash
        );

        if (!match) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        let redirect = '';

        if (user.role === 'business_owner') {
            redirect = '/business-dashboard.html';
        }
        else if (user.role === 'customer') {
            redirect = '/customer-dashboard.html';
        }
        else if (user.role === 'both') {
            redirect = '/both-dashboard.html';
        }
        else if (user.role === 'admin') {
            redirect = '/admin-dashboard.html';
        }
        else {
            return res.status(403).json({
                message: "Invalid user role"
            });
        }

        const loggedInUser = {
            user_id: user.user_id,
            name: user.name,
            email: user.email,
            role: user.role
        };

        createUserSession(req, res, loggedInUser, redirect);

    }
    catch (err) {

        console.log("Login error:", err);

        return res.status(500).json({
            message: "Login failed"
        });

    }

});


// GET LOGGED-IN USER
router.get('/me', function(req, res) {

    if (!req.session || !req.session.user) {
        return res.status(401).json({
            message: "Please login"
        });
    }

    res.json({
        ...req.session.user,
        user: req.session.user
    });

});


// LOGOUT
router.post('/logout', function(req, res) {

    req.session.destroy(function(err) {

        if (err) {
            return res.status(500).json({
                message: "Logout failed"
            });
        }

        const isSecureCookie = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';

        res.clearCookie('connect.sid', {
            httpOnly: true,
            secure: isSecureCookie,
            sameSite: 'lax',
            path: '/'
        });

        res.json({
            message: "Logged out successfully",
            redirect: '/login.html'
        });

    });

});

module.exports = router;
