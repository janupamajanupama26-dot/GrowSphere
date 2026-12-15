
const express = require('express');
const db = require('../config/db');

const router = express.Router();

// Check business owner or both account login
function checkBusinessOwner(req, res, next) {

    if (!req.session.user) {
        return res.status(401).json({
            message: "Please login first"
        });
    }

    const role = req.session.user.role;

    if (role !== 'business_owner' && role !== 'both') {
        return res.status(403).json({
            message: "Access denied"
        });
    }

    next();
}

// Get business ID of logged-in owner
async function getBusinessId(ownerId) {

    const [rows] = await db.promise().query(
        "SELECT business_id FROM businesses WHERE owner_id = ?",
        [ownerId]
    );

    if (rows.length === 0) {
        return null;
    }

    return rows[0].business_id;
}

// Display all products
router.get('/', checkBusinessOwner, async function(req, res) {

    try {

        const businessId = await getBusinessId(req.session.user.user_id);

        if (!businessId) {
            return res.status(400).json({
                message: "Please create your business profile first"
            });
        }

        const [products] = await db.promise().query(
            "SELECT * FROM products WHERE business_id = ? ORDER BY product_id DESC",
            [businessId]
        );

        res.json(products);

    } catch (err) {

        console.log(err);

        res.status(500).json({
            message: "Unable to load products"
        });

    }

});

// Add a new product
router.post('/', checkBusinessOwner, async function(req, res) {

    const { name, description, price, availability } = req.body;

    if (!name || !name.trim() ||
        price === undefined || price === null || price === '' ||
        !Number.isFinite(Number(price)) || Number(price) <= 0 ||
        !['Available', 'Out of Stock'].includes(availability)) {

        return res.status(400).json({
            message: "Please enter valid product details"
        });
    }

    try {

        const businessId = await getBusinessId(req.session.user.user_id);

        if (!businessId) {
            return res.status(400).json({
                message: "Please create your business profile first"
            });
        }

        await db.promise().query(
            `INSERT INTO products
            (business_id, name, description, price, availability)
            VALUES (?, ?, ?, ?, ?)`,
            [
                businessId,
                name.trim(),
                description || '',
                Number(price),
                availability
            ]
        );

        res.json({
            message: "Product added successfully"
        });

    } catch (err) {

        console.log(err);

        res.status(500).json({
            message: "Unable to add product"
        });

    }

});

// Update a product
router.put('/:id', checkBusinessOwner, async function(req, res) {

    const productId = req.params.id;

    const { name, description, price, availability } = req.body;

    if (!Number.isInteger(Number(productId)) ||
        Number(productId) <= 0 ||
        !name || !name.trim() ||
        price === undefined || price === null || price === '' ||
        !Number.isFinite(Number(price)) || Number(price) <= 0 ||
        !['Available', 'Out of Stock'].includes(availability)) {

        return res.status(400).json({
            message: "Please enter valid product details"
        });
    }

    try {

        const businessId = await getBusinessId(req.session.user.user_id);

        if (!businessId) {
            return res.status(400).json({
                message: "Business profile not found"
            });
        }

        const [result] = await db.promise().query(
            `UPDATE products
            SET name = ?, description = ?, price = ?, availability = ?
            WHERE product_id = ? AND business_id = ?`,
            [
                name.trim(),
                description || '',
                Number(price),
                availability,
                productId,
                businessId
            ]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Product not found"
            });
        }

        res.json({
            message: "Product updated successfully"
        });

    } catch (err) {

        console.log(err);

        res.status(500).json({
            message: "Unable to update product"
        });

    }

});

// Delete a product
router.delete('/:id', checkBusinessOwner, async function(req, res) {

    const productId = req.params.id;

    if (!Number.isInteger(Number(productId)) || Number(productId) <= 0) {
        return res.status(400).json({
            message: "Invalid product ID"
        });
    }

    try {

        const businessId = await getBusinessId(req.session.user.user_id);

        if (!businessId) {
            return res.status(400).json({
                message: "Business profile not found"
            });
        }

        const [result] = await db.promise().query(
            "DELETE FROM products WHERE product_id = ? AND business_id = ?",
            [productId, businessId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Product not found"
            });
        }

        res.json({
            message: "Product deleted successfully"
        });

    } catch (err) {

        console.log(err);

        // Product is linked to an existing order
        if (err.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json({
                message: "This product is linked to an existing order and cannot be deleted. Please edit the product and mark it as Out of Stock."
            });
        }

        res.status(500).json({
            message: "Unable to delete product. Please try again."
        });

    }

});

module.exports = router;
