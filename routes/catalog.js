
const express = require('express');
const db = require('../config/db');

const router = express.Router();

// Get all registered businesses
router.get('/businesses', async function(req, res) {
    try {
        const [businesses] = await db.promise().query(
            `SELECT
                b.business_id,
                b.business_name,
                b.description,
                b.contact_details,
                u.name AS owner_name
             FROM businesses b
             JOIN users u ON b.owner_id = u.user_id
             ORDER BY b.business_id DESC`
        );

        res.json(businesses);
    }
    catch (err) {
        console.log('Business loading error:', err);

        res.status(500).json({
            message: 'Unable to load businesses'
        });
    }
});

// Get available products belonging to a selected business
router.get('/businesses/:id/products', async function(req, res) {
    const businessId = Number(req.params.id);

    if (!Number.isInteger(businessId) || businessId <= 0) {
        return res.status(400).json({
            message: 'Invalid business ID'
        });
    }

    try {
        const [businesses] = await db.promise().query(
            'SELECT business_id FROM businesses WHERE business_id = ?',
            [businessId]
        );

        if (businesses.length === 0) {
            return res.status(404).json({
                message: 'Business not found'
            });
        }

        const [products] = await db.promise().query(
            `SELECT
                product_id,
                business_id,
                name,
                description,
                price,
                availability
             FROM products
             WHERE business_id = ?
             ORDER BY product_id DESC`,
            [businessId]
        );

        res.json(products);
    }
    catch (err) {
        console.log('Product loading error:', err);

        res.status(500).json({
            message: 'Unable to load products'
        });
    }
});

module.exports = router;
