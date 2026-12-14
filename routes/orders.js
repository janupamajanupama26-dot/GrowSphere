
const express = require('express');
const db = require('../config/db');

const router = express.Router();

// Check business owner or both account login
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

// Check customer or both account login
function checkCustomer(req, res, next) {

    if (!req.session.user) {
        return res.status(401).json({
            message: 'Please login first'
        });
    }

    const role = req.session.user.role;

    if (role !== 'customer' && role !== 'both') {
        return res.status(403).json({
            message: 'Only customers can place orders'
        });
    }

    next();
}

// Get the business ID of the logged-in owner
async function getBusinessId(ownerId) {

    const [rows] = await db.promise().query(
        'SELECT business_id FROM businesses WHERE owner_id = ?',
        [ownerId]
    );

    if (rows.length === 0) {
        return null;
    }

    return rows[0].business_id;
}

// CUSTOMER: Place a new order
router.post('/customer/place', checkCustomer, async function(req, res) {

    const { items } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({
            message: 'Please select at least one product'
        });
    }

    const quantities = new Map();

    for (const item of items) {

        const productId = Number(item.product_id);
        const quantity = Number(item.quantity);

        if (
            !Number.isInteger(productId) ||
            productId <= 0 ||
            !Number.isInteger(quantity) ||
            quantity <= 0
        ) {
            return res.status(400).json({
                message: 'Invalid product or quantity'
            });
        }

        quantities.set(
            productId,
            (quantities.get(productId) || 0) + quantity
        );
    }

    const productIds = Array.from(quantities.keys());

    let connection;

    try {

        const placeholders = productIds.map(() => '?').join(',');

        const [products] = await db.promise().query(
            `SELECT product_id, business_id, price, availability
             FROM products
             WHERE product_id IN (${placeholders})`,
            productIds
        );

        if (products.length !== productIds.length) {
            return res.status(400).json({
                message: 'One or more products were not found'
            });
        }

        const businessId = products[0].business_id;

        const differentBusiness = products.some(function(product) {
            return product.business_id !== businessId;
        });

        if (differentBusiness) {
            return res.status(400).json({
                message: 'Please place separate orders for different businesses'
            });
        }

        const unavailable = products.some(function(product) {
            return String(product.availability).toLowerCase() !== 'available';
        });

        if (unavailable) {
            return res.status(400).json({
                message: 'One or more selected products are out of stock'
            });
        }

        let total = 0;

        products.forEach(function(product) {
            total += Number(product.price) * quantities.get(product.product_id);
        });

        connection = await db.promise().getConnection();

        await connection.beginTransaction();

        const [orderResult] = await connection.query(
            `INSERT INTO orders
             (customer_id, business_id, status, total)
             VALUES (?, ?, 'Pending', ?)`,
            [
                req.session.user.user_id,
                businessId,
                total
            ]
        );

        const orderId = orderResult.insertId;

        for (const product of products) {

            await connection.query(
                `INSERT INTO order_items
                 (order_id, product_id, quantity, unit_price)
                 VALUES (?, ?, ?, ?)`,
                [
                    orderId,
                    product.product_id,
                    quantities.get(product.product_id),
                    product.price
                ]
            );

        }

        await connection.commit();

        res.status(201).json({
            message: 'Order placed successfully',
            order_id: orderId,
            total: total
        });

    }
    catch (err) {

        if (connection) {
            try {
                await connection.rollback();
            }
            catch (rollbackError) {
                console.log('Rollback error:', rollbackError);
            }
        }

        console.log('Order placement error:', err);

        res.status(500).json({
            message: 'Unable to place order'
        });

    }
    finally {

        if (connection) {
            connection.release();
        }

    }

});

// CUSTOMER: View their own orders
router.get('/customer/my-orders', checkCustomer, async function(req, res) {

    try {

        const [orders] = await db.promise().query(
            `SELECT
                o.order_id,
                o.order_date,
                o.status,
                o.total,
                b.business_name
             FROM orders o
             JOIN businesses b ON o.business_id = b.business_id
             WHERE o.customer_id = ?
             ORDER BY o.order_date DESC`,
            [req.session.user.user_id]
        );

        res.json(orders);

    }
    catch (err) {

        console.log(err);

        res.status(500).json({
            message: 'Unable to load your orders'
        });

    }

});

// BUSINESS OWNER: View all orders received by the business
router.get('/', checkBusinessOwner, async function(req, res) {

    try {

        const businessId = await getBusinessId(req.session.user.user_id);

        if (!businessId) {
            return res.json([]);
        }

        const [orders] = await db.promise().query(
            `SELECT
                o.order_id,
                o.order_date,
                o.status,
                o.total,
                u.name AS customer_name,
                u.email AS customer_email
             FROM orders o
             JOIN users u ON o.customer_id = u.user_id
             WHERE o.business_id = ?
             ORDER BY o.order_date DESC`,
            [businessId]
        );

        res.json(orders);

    }
    catch (err) {

        console.log(err);

        res.status(500).json({
            message: 'Unable to load orders'
        });

    }

});

// BUSINESS OWNER: View the items belonging to one order
router.get('/:id', checkBusinessOwner, async function(req, res) {

    try {

        const orderId = Number(req.params.id);

        if (!Number.isInteger(orderId) || orderId <= 0) {
            return res.status(400).json({
                message: 'Invalid order ID'
            });
        }

        const businessId = await getBusinessId(req.session.user.user_id);

        if (!businessId) {
            return res.status(404).json({
                message: 'Business not found'
            });
        }

        const [orders] = await db.promise().query(
            `SELECT order_id
             FROM orders
             WHERE order_id = ? AND business_id = ?`,
            [orderId, businessId]
        );

        if (orders.length === 0) {
            return res.status(404).json({
                message: 'Order not found'
            });
        }

        const [items] = await db.promise().query(
            `SELECT
                oi.quantity,
                oi.unit_price,
                p.name AS product_name
             FROM order_items oi
             JOIN products p ON oi.product_id = p.product_id
             WHERE oi.order_id = ?`,
            [orderId]
        );

        res.json(items);

    }
    catch (err) {

        console.log(err);

        res.status(500).json({
            message: 'Unable to load order details'
        });

    }

});

// BUSINESS OWNER: Update the status of an order
router.put('/:id', checkBusinessOwner, async function(req, res) {

    const { status } = req.body;
    const orderId = Number(req.params.id);

    const allowedStatuses = [
        'Pending',
        'Processing',
        'Completed',
        'Cancelled'
    ];

    if (
        !Number.isInteger(orderId) ||
        orderId <= 0 ||
        !allowedStatuses.includes(status)
    ) {
        return res.status(400).json({
            message: 'Invalid order details'
        });
    }

    try {

        const businessId = await getBusinessId(req.session.user.user_id);

        if (!businessId) {
            return res.status(404).json({
                message: 'Business not found'
            });
        }

        const [result] = await db.promise().query(
            `UPDATE orders
             SET status = ?
             WHERE order_id = ? AND business_id = ?`,
            [status, orderId, businessId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: 'Order not found'
            });
        }

        res.json({
            message: 'Order status updated successfully'
        });

    }
    catch (err) {

        console.log(err);

        res.status(500).json({
            message: 'Unable to update order status'
        });

    }

});

module.exports = router;
