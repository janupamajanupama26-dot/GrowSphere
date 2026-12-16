
const express = require('express');
const db = require('../config/db');

const router = express.Router();

// Check login
function checkLogin(req, res, next) {

    if (!req.session.user) {
        return res.status(401).json({
            message: "Please login first"
        });
    }

    next();
}

// Check customer access
function checkCustomer(req, res, next) {

    if (
        req.session.user.role !== 'customer' &&
        req.session.user.role !== 'both'
    ) {
        return res.status(403).json({
            message: "Customer access denied"
        });
    }

    next();
}

// Check business owner access
function checkBusinessOwner(req, res, next) {

    if (
        req.session.user.role !== 'business_owner' &&
        req.session.user.role !== 'both'
    ) {
        return res.status(403).json({
            message: "Business owner access denied"
        });
    }

    next();
}

// Get business ID of logged-in owner
async function getBusinessId(userId) {

    const [businesses] = await db.promise().query(
        'SELECT business_id FROM businesses WHERE owner_id = ?',
        [userId]
    );

    return businesses.length > 0 ? businesses[0].business_id : null;
}

// Customer sends an enquiry
router.post('/', checkLogin, checkCustomer, async (req, res) => {

    try {

        const { business_id, message } = req.body;

        if (!business_id || !message || !message.trim()) {
            return res.status(400).json({
                message: "Business and enquiry message are required"
            });
        }

        const [businesses] = await db.promise().query(
            'SELECT business_id FROM businesses WHERE business_id = ?',
            [business_id]
        );

        if (businesses.length === 0) {
            return res.status(404).json({
                message: "Business not found"
            });
        }

        const [result] = await db.promise().query(
            `INSERT INTO enquiries
            (customer_id, business_id, message)
            VALUES (?, ?, ?)`,
            [
                req.session.user.user_id,
                business_id,
                message.trim()
            ]
        );

        // Get business-specific enquiry number
        const [numberResult] = await db.promise().query(
            `SELECT COUNT(*) AS enquiry_number
            FROM enquiries
            WHERE business_id = ?
            AND enquiry_id <= ?`,
            [business_id, result.insertId]
        );

        res.status(201).json({
            message: "Enquiry sent successfully",
            enquiry_id: result.insertId,
            enquiry_number: numberResult[0].enquiry_number
        });

    }
    catch (error) {

        console.log("Send enquiry error:", error);

        res.status(500).json({
            message: "Unable to send enquiry"
        });

    }

});

// Customer views their enquiries and owner replies
router.get('/my-enquiries', checkLogin, checkCustomer, async (req, res) => {

    try {

        const [enquiries] = await db.promise().query(
            `SELECT
                e.enquiry_id,
                (
                    SELECT COUNT(*)
                    FROM enquiries earlier
                    WHERE earlier.business_id = e.business_id
                    AND earlier.enquiry_id <= e.enquiry_id
                ) AS enquiry_number,
                e.message,
                e.reply,
                e.date,
                e.status,
                b.business_name
            FROM enquiries e
            JOIN businesses b
                ON e.business_id = b.business_id
            WHERE e.customer_id = ?
            ORDER BY e.date DESC`,
            [req.session.user.user_id]
        );

        res.json(enquiries);

    }
    catch (error) {

        console.log("Customer enquiries error:", error);

        res.status(500).json({
            message: "Unable to fetch enquiries"
        });

    }

});

// Business owner views enquiries received
router.get('/business-enquiries', checkLogin, checkBusinessOwner, async (req, res) => {

    try {

        const businessId = await getBusinessId(
            req.session.user.user_id
        );

        if (!businessId) {
            return res.status(404).json({
                message: "Business profile not found"
            });
        }

        const [enquiries] = await db.promise().query(
            `SELECT
                e.enquiry_id,
                (
                    SELECT COUNT(*)
                    FROM enquiries earlier
                    WHERE earlier.business_id = e.business_id
                    AND earlier.enquiry_id <= e.enquiry_id
                ) AS enquiry_number,
                e.message,
                e.reply,
                e.date,
                e.status,
                u.name AS customer_name,
                u.email AS customer_email
            FROM enquiries e
            JOIN users u
                ON e.customer_id = u.user_id
            WHERE e.business_id = ?
            ORDER BY e.date DESC`,
            [businessId]
        );

        res.json(enquiries);

    }
    catch (error) {

        console.log("Business enquiries error:", error);

        res.status(500).json({
            message: "Unable to fetch business enquiries"
        });

    }

});

// Business owner replies to an enquiry
router.post('/:id/reply', checkLogin, checkBusinessOwner, async (req, res) => {

    try {

        const enquiryId = Number(req.params.id);
        const { reply } = req.body;

        if (
            !Number.isInteger(enquiryId) ||
            enquiryId <= 0 ||
            typeof reply !== 'string' ||
            !reply.trim()
        ) {
            return res.status(400).json({
                message: "Valid enquiry ID and reply are required"
            });
        }

        if (reply.trim().length > 5000) {
            return res.status(400).json({
                message: "Reply cannot exceed 5000 characters"
            });
        }

        const businessId = await getBusinessId(
            req.session.user.user_id
        );

        if (!businessId) {
            return res.status(404).json({
                message: "Business profile not found"
            });
        }

        const [result] = await db.promise().query(
            `UPDATE enquiries
            SET reply = ?, status = 'Responded'
            WHERE enquiry_id = ?
            AND business_id = ?`,
            [reply.trim(), enquiryId, businessId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Enquiry not found"
            });
        }

        res.json({
            message: "Reply sent successfully"
        });

    }
    catch (error) {

        console.log("Send enquiry reply error:", error);

        res.status(500).json({
            message: "Unable to send reply"
        });

    }

});

// Business owner updates enquiry status
router.put('/:id/status', checkLogin, checkBusinessOwner, async (req, res) => {

    try {

        const enquiryId = Number(req.params.id);
        const { status } = req.body;

        const allowedStatuses = [
            'Pending',
            'Responded',
            'Closed'
        ];

        if (
            !Number.isInteger(enquiryId) ||
            enquiryId <= 0 ||
            !allowedStatuses.includes(status)
        ) {
            return res.status(400).json({
                message: "Invalid enquiry ID or status"
            });
        }

        const businessId = await getBusinessId(
            req.session.user.user_id
        );

        if (!businessId) {
            return res.status(404).json({
                message: "Business profile not found"
            });
        }

        const [result] = await db.promise().query(
            `UPDATE enquiries
            SET status = ?
            WHERE enquiry_id = ?
            AND business_id = ?`,
            [status, enquiryId, businessId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Enquiry not found"
            });
        }

        res.json({
            message: "Enquiry status updated successfully"
        });

    }
    catch (error) {

        console.log("Update enquiry error:", error);

        res.status(500).json({
            message: "Unable to update enquiry"
        });

    }

});

module.exports = router;
