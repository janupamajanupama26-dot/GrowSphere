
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

// Delete an eligible user
router.delete('/users/:id', checkAdmin, async function(req, res) {
    const userId = Number(req.params.id);
    const adminId = Number(req.session.user.user_id);

    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(400).json({
            message: 'Invalid user ID'
        });
    }

    if (userId === adminId) {
        return res.status(403).json({
            message: 'You cannot delete your own Admin account'
        });
    }

    let connection;

    try {
        connection = await db.promise().getConnection();
        await connection.beginTransaction();

        const [users] = await connection.query(
            `SELECT user_id, role
             FROM users
             WHERE user_id = ?
             FOR UPDATE`,
            [userId]
        );

        if (users.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                message: 'User not found'
            });
        }

        if (users[0].role === 'admin') {
            await connection.rollback();

            return res.status(403).json({
                message: 'Admin accounts cannot be deleted here'
            });
        }

        const [businesses] = await connection.query(
            'SELECT business_id FROM businesses WHERE owner_id = ?',
            [userId]
        );

        if (businesses.length > 0) {
            await connection.rollback();

            return res.status(409).json({
                message: 'This user owns a registered business. The business must be transferred or handled before deleting this user.'
            });
        }

        const [orders] = await connection.query(
            'SELECT order_id FROM orders WHERE customer_id = ? LIMIT 1',
            [userId]
        );

        if (orders.length > 0) {
            await connection.rollback();

            return res.status(409).json({
                message: 'This user has existing orders and cannot be deleted.'
            });
        }

        const [enquiries] = await connection.query(
            'SELECT enquiry_id FROM enquiries WHERE customer_id = ? LIMIT 1',
            [userId]
        );

        if (enquiries.length > 0) {
            await connection.rollback();

            return res.status(409).json({
                message: 'This user has existing enquiries and cannot be deleted.'
            });
        }

        await connection.query(
            'DELETE FROM users WHERE user_id = ?',
            [userId]
        );

        await connection.commit();

        res.json({
            message: 'User deleted successfully',
            user_id: userId
        });

    } catch (err) {
        if (connection) {
            await connection.rollback();
        }

        console.log('Admin delete user error:', err);

        res.status(500).json({
            message: 'Failed to delete user'
        });

    } finally {
        if (connection) {
            connection.release();
        }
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
