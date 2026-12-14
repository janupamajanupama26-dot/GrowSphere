
const express = require('express');
const db = require('../config/db');

const router = express.Router();

// Admin access protection
function checkAdmin(req, res, next) {
    if (!req.session.user || req.session.user.role !== 'admin') {
        return res.status(403).json({
            message: 'Admin access required'
        });
    }

    next();
}

// Dashboard statistics
router.get('/stats', checkAdmin, async function(req, res) {
    try {
        const queries = [
            'SELECT COUNT(*) AS total FROM users',
            'SELECT COUNT(*) AS total FROM businesses',
            'SELECT COUNT(*) AS total FROM orders',
            'SELECT COUNT(*) AS total FROM enquiries',
            'SELECT COUNT(*) AS total FROM learning_resources'
        ];

        const results = [];

        for (const query of queries) {
            const [rows] = await db.promise().query(query);
            results.push(rows[0].total);
        }

        res.json({
            users: results[0],
            businesses: results[1],
            orders: results[2],
            enquiries: results[3],
            resources: results[4]
        });

    } catch (err) {
        console.log('Admin statistics error:', err);
        res.status(500).json({
            message: 'Failed to load statistics'
        });
    }
});

// View all users
router.get('/users', checkAdmin, async function(req, res) {
    try {
        const [users] = await db.promise().query(
            `SELECT user_id, name, email, role
             FROM users
             ORDER BY user_id DESC`
        );

        res.json(users);

    } catch (err) {
        console.log('Admin users error:', err);
        res.status(500).json({
            message: 'Failed to load users'
        });
    }
});

// View all businesses
router.get('/businesses', checkAdmin, async function(req, res) {
    try {
        const [businesses] = await db.promise().query(
            `SELECT b.business_id, b.business_name,
                    b.description, b.contact_details,
                    u.name AS owner_name,
                    u.email AS owner_email
             FROM businesses b
             JOIN users u ON b.owner_id = u.user_id
             ORDER BY b.business_id DESC`
        );

        res.json(businesses);

    } catch (err) {
        console.log('Admin businesses error:', err);
        res.status(500).json({
            message: 'Failed to load businesses'
        });
    }
});

// View platform activities
router.get('/activities', checkAdmin, async function(req, res) {
    try {
        const [activities] = await db.promise().query(
            `SELECT activity_id, user_name, user_email,
                    activity_type, description, created_at
             FROM activity_logs
             ORDER BY activity_id DESC
             LIMIT 100`
        );

        res.json(activities);

    } catch (err) {
        console.log('Admin activities error:', err);
        res.status(500).json({
            message: 'Failed to load activities'
        });
    }
});

module.exports = router;
