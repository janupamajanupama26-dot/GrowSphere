
const express = require('express');
const db = require('../config/db');

const router = express.Router();

// Check login
function checkLogin(req, res, next) {
    if (!req.session.user) {
        return res.status(401).json({
            message: 'Please login first'
        });
    }

    next();
}

// Check business owner or both account
function checkBusinessOwner(req, res, next) {
    if (!req.session.user) {
        return res.status(401).json({
            message: 'Please login first'
        });
    }

    const role = req.session.user.role;

    if (role !== 'business_owner' && role !== 'both') {
        return res.status(403).json({
            message: 'Access denied'
        });
    }

    next();
}

// Get own business profile
router.get('/profile', checkBusinessOwner, async function(req, res) {
    try {
        const ownerId = req.session.user.user_id;

        const [rows] = await db.promise().query(
            'SELECT * FROM businesses WHERE owner_id = ?',
            [ownerId]
        );

        res.json(rows[0] || {});
    } catch (err) {
        console.log(err);

        res.status(500).json({
            message: 'Unable to load business profile'
        });
    }
});

// Get a business for customer viewing
router.get('/:businessId', checkLogin, async function(req, res) {
    try {
        const businessId = Number(req.params.businessId);

        if (!Number.isInteger(businessId) || businessId <= 0) {
            return res.status(400).json({
                message: 'Invalid business ID'
            });
        }

        const [rows] = await db.promise().query(
            `SELECT
                business_id,
                business_name,
                description,
                contact_details
             FROM businesses
             WHERE business_id = ?`,
            [businessId]
        );

        if (rows.length === 0) {
            return res.status(404).json({
                message: 'Business not found'
            });
        }

        res.json(rows[0]);
    } catch (err) {
        console.log(err);

        res.status(500).json({
            message: 'Unable to load business details'
        });
    }
});

// Save or update own business profile
router.post('/profile', checkBusinessOwner, async function(req, res) {
    const ownerId = req.session.user.user_id;

    const {
        business_name,
        description,
        contact_details
    } = req.body;

    if (!business_name || !business_name.trim()) {
        return res.status(400).json({
            message: 'Business name is required'
        });
    }

    try {
        const [rows] = await db.promise().query(
            'SELECT business_id FROM businesses WHERE owner_id = ?',
            [ownerId]
        );

        if (rows.length > 0) {
            await db.promise().query(
                `UPDATE businesses
                 SET business_name = ?, description = ?, contact_details = ?
                 WHERE owner_id = ?`,
                [
                    business_name.trim(),
                    description || '',
                    contact_details || '',
                    ownerId
                ]
            );
        } else {
            await db.promise().query(
                `INSERT INTO businesses
                 (owner_id, business_name, description, contact_details)
                 VALUES (?, ?, ?, ?)`,
                [
                    ownerId,
                    business_name.trim(),
                    description || '',
                    contact_details || ''
                ]
            );
        }

        res.json({
            message: 'Business profile saved successfully'
        });
    } catch (err) {
        console.log(err);

        res.status(500).json({
            message: 'Unable to save business profile'
        });
    }
});

module.exports = router;
