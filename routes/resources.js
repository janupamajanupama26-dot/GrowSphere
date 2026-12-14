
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

// Check admin access
function checkAdmin(req, res, next) {
    if (!req.session.user || req.session.user.role !== 'admin') {
        return res.status(403).json({
            message: "Admin access required"
        });
    }

    next();
}

// Get all learning resources
router.get('/', checkLogin, async function(req, res) {
    try {
        const [resources] = await db.promise().query(
            `SELECT * FROM learning_resources
             ORDER BY resource_id DESC`
        );

        res.json(resources);
    }
    catch (err) {
        console.log("Resources fetch error:", err);

        res.status(500).json({
            message: "Failed to load resources"
        });
    }
});

// Add learning resource - Admin only
router.post('/', checkAdmin, async function(req, res) {
    const { title, description, category, resource_link } = req.body;

    if (!title || !title.trim()) {
        return res.status(400).json({
            message: "Resource title is required"
        });
    }

    try {
        const [result] = await db.promise().query(
            `INSERT INTO learning_resources
            (title, description, category, resource_link)
            VALUES (?, ?, ?, ?)`,
            [
                title.trim(),
                description || null,
                category || null,
                resource_link || null
            ]
        );

        res.status(201).json({
            message: "Learning resource added successfully",
            resource_id: result.insertId
        });
    }
    catch (err) {
        console.log("Resource add error:", err);

        res.status(500).json({
            message: "Failed to add resource"
        });
    }
});

// Update learning resource - Admin only
router.put('/:id', checkAdmin, async function(req, res) {
    const id = Number(req.params.id);
    const { title, description, category, resource_link } = req.body;

    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({
            message: "Invalid resource ID"
        });
    }

    if (!title || !title.trim()) {
        return res.status(400).json({
            message: "Resource title is required"
        });
    }

    try {
        const [result] = await db.promise().query(
            `UPDATE learning_resources
             SET title = ?, description = ?, category = ?, resource_link = ?
             WHERE resource_id = ?`,
            [
                title.trim(),
                description || null,
                category || null,
                resource_link || null,
                id
            ]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Resource not found"
            });
        }

        res.json({
            message: "Resource updated successfully"
        });
    }
    catch (err) {
        console.log("Resource update error:", err);

        res.status(500).json({
            message: "Failed to update resource"
        });
    }
});

// Delete learning resource - Admin only
router.delete('/:id', checkAdmin, async function(req, res) {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({
            message: "Invalid resource ID"
        });
    }

    try {
        const [result] = await db.promise().query(
            `DELETE FROM learning_resources
             WHERE resource_id = ?`,
            [id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Resource not found"
            });
        }

        res.json({
            message: "Resource deleted successfully"
        });
    }
    catch (err) {
        console.log("Resource delete error:", err);

        res.status(500).json({
            message: "Failed to delete resource"
        });
    }
});

module.exports = router;
