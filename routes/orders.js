
const express = require('express');
const db = require('../config/db');

const router = express.Router();

// Check business owner login
function checkBusinessOwner(req, res, next) {
    if (!req.session.user) {
        return res.status(401).json({ message: 'Please login first' });
    }

    if (!['business_owner', 'both'].includes(req.session.user.role)) {
        return res.status(403).json({ message: 'Access denied' });
    }

    next();
}

// Check customer login
function checkCustomer(req, res, next) {
    if (!req.session.user) {
        return res.status(401).json({ message: 'Please login first' });
    }

    if (!['customer', 'both'].includes(req.session.user.role)) {
        return res.status(403).json({
            message: 'Only customers can manage their orders'
        });
    }

    next();
}

// Get business ID of logged-in owner
async function getBusinessId(ownerId) {
    const [rows] = await db.promise().query(
        'SELECT business_id FROM businesses WHERE owner_id = ?',
        [ownerId]
    );

    return rows.length ? rows[0].business_id : null;
}

// CUSTOMER: Place an order
router.post('/customer/place', checkCustomer, async function(req, res) {
    const { items, payment_method } = req.body;

    const allowedPaymentMethods = ['COD', 'Online Payment'];

    if (!allowedPaymentMethods.includes(payment_method)) {
        return res.status(400).json({
            message: 'Please select a valid payment method'
        });
    }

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
            !Number.isInteger(productId) || productId <= 0 ||
            !Number.isInteger(quantity) || quantity <= 0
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
    const pool = db.promise();
    let connection;
    let transactionStarted = false;

    try {
        const placeholders = productIds.map(() => '?').join(',');

        const [products] = await pool.query(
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

        if (products.some(p => Number(p.business_id) !== Number(businessId))) {
            return res.status(400).json({
                message: 'Please place separate orders for different businesses'
            });
        }

        if (products.some(p =>
            String(p.availability).toLowerCase() !== 'available'
        )) {
            return res.status(400).json({
                message: 'One or more products are out of stock'
            });
        }

        let total = 0;

        products.forEach(product => {
            total += Number(product.price) *
                quantities.get(Number(product.product_id));
        });

        connection = await pool.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const [orderResult] = await connection.query(
            `INSERT INTO orders
             (customer_id, business_id, status, total, payment_method)
             VALUES (?, ?, 'Pending', ?, ?)`,
            [
                req.session.user.user_id,
                businessId,
                total,
                payment_method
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
                    quantities.get(Number(product.product_id)),
                    product.price
                ]
            );
        }

        await connection.commit();
        transactionStarted = false;

        // Get business-specific display order number
        const [numberRows] = await pool.query(
            `SELECT COUNT(*) AS order_number
             FROM orders
             WHERE business_id = ?
               AND order_id <= ?`,
            [businessId, orderId]
        );

        const orderNumber = Number(numberRows[0].order_number);

        return res.status(201).json({
            message: 'Order placed successfully',
            order_id: orderId,
            order_number: orderNumber,
            total: total,
            payment_method: payment_method
        });

    } catch (err) {
        if (transactionStarted && connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.log('Rollback error:', rollbackError);
            }
        }

        console.log('Order placement error:', err);

        return res.status(500).json({
            message: 'Unable to place order',
            error: err.message,
            code: err.code
        });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// CUSTOMER: View own orders
router.get('/customer/my-orders', checkCustomer, async function(req, res) {
    try {
        const [orders] = await db.promise().query(
            `SELECT
                o.order_id,
                (
                    SELECT COUNT(*)
                    FROM orders earlier
                    WHERE earlier.business_id = o.business_id
                      AND earlier.order_id <= o.order_id
                ) AS order_number,
                o.order_date,
                o.status,
                o.total,
                o.payment_method,
                b.business_name
             FROM orders o
             JOIN businesses b ON o.business_id = b.business_id
             WHERE o.customer_id = ?
             ORDER BY o.order_date DESC`,
            [req.session.user.user_id]
        );

        res.json(orders);

    } catch (err) {
        console.log('Customer orders error:', err);
        res.status(500).json({
            message: 'Unable to load your orders'
        });
    }
});

// CUSTOMER: Cancel own pending order
router.put('/customer/cancel/:id', checkCustomer, async function(req, res) {
    const orderId = Number(req.params.id);

    if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({
            message: 'Invalid order ID'
        });
    }

    try {
        const [orders] = await db.promise().query(
            `SELECT order_id, status
             FROM orders
             WHERE order_id = ? AND customer_id = ?`,
            [orderId, req.session.user.user_id]
        );

        if (orders.length === 0) {
            return res.status(404).json({
                message: 'Order not found'
            });
        }

        if (orders[0].status !== 'Pending') {
            return res.status(409).json({
                message: 'Only pending orders can be cancelled'
            });
        }

        const [result] = await db.promise().query(
            `UPDATE orders
             SET status = 'Cancelled'
             WHERE order_id = ?
               AND customer_id = ?
               AND status = 'Pending'`,
            [orderId, req.session.user.user_id]
        );

        if (result.affectedRows === 0) {
            return res.status(409).json({
                message: 'This order can no longer be cancelled'
            });
        }

        res.json({
            message: 'Order cancelled successfully'
        });

    } catch (err) {
        console.log('Cancel order error:', err);
        res.status(500).json({
            message: 'Unable to cancel order'
        });
    }
});

// BUSINESS OWNER: View received orders
router.get('/', checkBusinessOwner, async function(req, res) {
    try {
        const businessId = await getBusinessId(req.session.user.user_id);

        if (!businessId) {
            return res.json([]);
        }

        const [orders] = await db.promise().query(
            `SELECT
                o.order_id,
                (
                    SELECT COUNT(*)
                    FROM orders earlier
                    WHERE earlier.business_id = o.business_id
                      AND earlier.order_id <= o.order_id
                ) AS order_number,
                o.order_date,
                o.status,
                o.total,
                o.payment_method,
                u.name AS customer_name,
                u.email AS customer_email
             FROM orders o
             JOIN users u ON o.customer_id = u.user_id
             WHERE o.business_id = ?
             ORDER BY o.order_date DESC`,
            [businessId]
        );

        res.json(orders);

    } catch (err) {
        console.log('Business orders error:', err);
        res.status(500).json({
            message: 'Unable to load orders'
        });
    }
});

// BUSINESS OWNER: Sales analytics
router.get('/analytics/data', checkBusinessOwner, async function(req, res) {
    try {
        const businessId = await getBusinessId(req.session.user.user_id);

        if (!businessId) {
            return res.json({
                summary: {
                    totalSales: 0,
                    completedOrders: 0,
                    totalOrders: 0,
                    averageOrderValue: 0
                },
                statuses: [],
                salesTrend: [],
                topProducts: []
            });
        }

        const period = ['7d', '30d', '12m', 'all'].includes(req.query.period)
            ? req.query.period
            : '30d';

        let dateCondition = '';
        let trendFormat = '%Y-%m-%d';

        if (period === '7d') {
            dateCondition = ' AND o.order_date >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)';
        } else if (period === '30d') {
            dateCondition = ' AND o.order_date >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)';
        } else if (period === '12m') {
            dateCondition = ' AND o.order_date >= DATE_SUB(CURDATE(), INTERVAL 11 MONTH)';
            trendFormat = '%Y-%m';
        } else {
            trendFormat = '%Y-%m';
        }

        const [summaryRows] = await db.promise().query(
            `SELECT
                COUNT(*) AS total_orders,
                SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed_orders,
                COALESCE(SUM(CASE WHEN status = 'Completed' THEN total ELSE 0 END), 0) AS total_sales,
                COALESCE(AVG(CASE WHEN status = 'Completed' THEN total END), 0) AS average_order_value
             FROM orders o
             WHERE o.business_id = ?${dateCondition}`,
            [businessId]
        );

        const [statusRows] = await db.promise().query(
            `SELECT status, COUNT(*) AS order_count
             FROM orders o
             WHERE o.business_id = ?${dateCondition}
             GROUP BY status`,
            [businessId]
        );

        const [trendRows] = await db.promise().query(
            `SELECT
                DATE_FORMAT(o.order_date, ?) AS period_label,
                COALESCE(SUM(CASE WHEN o.status = 'Completed' THEN o.total ELSE 0 END), 0) AS sales,
                SUM(CASE WHEN o.status = 'Completed' THEN 1 ELSE 0 END) AS completed_orders
             FROM orders o
             WHERE o.business_id = ?${dateCondition}
             GROUP BY DATE_FORMAT(o.order_date, ?)
             ORDER BY MIN(o.order_date)`,
            [trendFormat, businessId, trendFormat]
        );

        const [productRows] = await db.promise().query(
            `SELECT
                p.name AS product_name,
                SUM(oi.quantity) AS units_sold,
                SUM(oi.quantity * oi.unit_price) AS product_sales
             FROM order_items oi
             JOIN orders o ON o.order_id = oi.order_id
             JOIN products p ON p.product_id = oi.product_id
             WHERE o.business_id = ?
               AND o.status = 'Completed'${dateCondition}
             GROUP BY p.product_id, p.name
             ORDER BY units_sold DESC
             LIMIT 5`,
            [businessId]
        );

        const summary = summaryRows[0] || {};

        res.json({
            period,
            summary: {
                totalSales: Number(summary.total_sales || 0),
                completedOrders: Number(summary.completed_orders || 0),
                totalOrders: Number(summary.total_orders || 0),
                averageOrderValue: Number(summary.average_order_value || 0)
            },
            statuses: statusRows.map(row => ({
                status: row.status,
                count: Number(row.order_count)
            })),
            salesTrend: trendRows.map(row => ({
                label: row.period_label,
                sales: Number(row.sales || 0),
                orders: Number(row.completed_orders || 0)
            })),
            topProducts: productRows.map(row => ({
                name: row.product_name,
                unitsSold: Number(row.units_sold || 0),
                sales: Number(row.product_sales || 0)
            }))
        });

    } catch (err) {
        console.log('Sales analytics error:', err);
        res.status(500).json({
            message: 'Unable to load sales analytics'
        });
    }
});

// BUSINESS OWNER: View order details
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
            `SELECT order_id, payment_method FROM orders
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

        res.json({
            payment_method: orders[0].payment_method,
            items: items
        });

    } catch (err) {
        console.log('Order details error:', err);
        res.status(500).json({
            message: 'Unable to load order details'
        });
    }
});

// BUSINESS OWNER: Update order status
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

    } catch (err) {
        console.log('Update order status error:', err);
        res.status(500).json({
            message: 'Unable to update order status'
        });
    }
});

module.exports = router;
