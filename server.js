
require('dotenv').config();

const express = require('express');
const session = require('express-session');
const db = require('./config/db');

const authRoutes = require('./routes/auth');
const businessRoutes = require('./routes/business');
const productRoutes = require('./routes/products');
const orderRoutes = require('./routes/orders');
const catalogRoutes = require('./routes/catalog');
const enquiryRoutes = require('./routes/enquiries');
const resourceRoutes = require('./routes/resources');
const adminRoutes = require('./routes/admin');

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
    secret: process.env.SESSION_SECRET || 'growsphere-development-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
        maxAge: 24 * 60 * 60 * 1000,
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax'
    }
}));

app.use('/api/auth', authRoutes);
app.use('/api/business', businessRoutes);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/catalog', catalogRoutes);
app.use('/api/enquiries', enquiryRoutes);
app.use('/api/resources', resourceRoutes);
app.use('/api/admin', adminRoutes);

app.use(express.static('public'));

async function createTables() {
    const queries = [
        `CREATE TABLE IF NOT EXISTS users (
            user_id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(100) NOT NULL,
            email VARCHAR(100) UNIQUE NOT NULL,
            password_hash VARCHAR(255) NOT NULL,
            role VARCHAR(20) NOT NULL
        )`,

        `CREATE TABLE IF NOT EXISTS businesses (
            business_id INT AUTO_INCREMENT PRIMARY KEY,
            owner_id INT NOT NULL,
            business_name VARCHAR(150) NOT NULL,
            description TEXT,
            contact_details VARCHAR(100),
            FOREIGN KEY (owner_id) REFERENCES users(user_id)
        )`,

        `CREATE TABLE IF NOT EXISTS products (
            product_id INT AUTO_INCREMENT PRIMARY KEY,
            business_id INT NOT NULL,
            name VARCHAR(150) NOT NULL,
            description TEXT,
            price DECIMAL(10,2) NOT NULL,
            availability VARCHAR(30),
            FOREIGN KEY (business_id) REFERENCES businesses(business_id)
        )`,

        `CREATE TABLE IF NOT EXISTS orders (
            order_id INT AUTO_INCREMENT PRIMARY KEY,
            customer_id INT NOT NULL,
            business_id INT NOT NULL,
            order_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            status VARCHAR(30) DEFAULT 'Pending',
            total DECIMAL(10,2) NOT NULL,
            FOREIGN KEY (customer_id) REFERENCES users(user_id),
            FOREIGN KEY (business_id) REFERENCES businesses(business_id)
        )`,

        `CREATE TABLE IF NOT EXISTS order_items (
            order_item_id INT AUTO_INCREMENT PRIMARY KEY,
            order_id INT NOT NULL,
            product_id INT NOT NULL,
            quantity INT NOT NULL,
            unit_price DECIMAL(10,2) NOT NULL,
            FOREIGN KEY (order_id) REFERENCES orders(order_id),
            FOREIGN KEY (product_id) REFERENCES products(product_id)
        )`,

        `CREATE TABLE IF NOT EXISTS enquiries (
            enquiry_id INT AUTO_INCREMENT PRIMARY KEY,
            customer_id INT NOT NULL,
            business_id INT NOT NULL,
            message TEXT NOT NULL,
            date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            status VARCHAR(30) DEFAULT 'Pending',
            reply TEXT NULL,
            FOREIGN KEY (customer_id) REFERENCES users(user_id),
            FOREIGN KEY (business_id) REFERENCES businesses(business_id)
        )`,

        `CREATE TABLE IF NOT EXISTS learning_resources (
            resource_id INT AUTO_INCREMENT PRIMARY KEY,
            title VARCHAR(150) NOT NULL,
            description TEXT,
            category VARCHAR(100),
            resource_link VARCHAR(255)
        )`
    ];

    for (const query of queries) {
        await db.promise().query(query);
    }

    console.log("All GrowSphere tables created successfully");
}

async function startServer() {
    try {
        await createTables();

        const PORT = process.env.PORT || 3000;

        app.listen(PORT, function() {
            console.log("GrowSphere server running on port " + PORT);
        });
    } catch (err) {
        console.log("GrowSphere startup failed:", err);
    }
}

startServer();
