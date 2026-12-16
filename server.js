require('dotenv').config();

const path = require('path');
const express = require('express');
const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const db = require('./config/db');
const { ensureTables } = require('./db/schema');

const authRoutes = require('./routes/auth');
const businessRoutes = require('./routes/business');
const productRoutes = require('./routes/products');
const orderRoutes = require('./routes/orders');
const catalogRoutes = require('./routes/catalog');
const enquiryRoutes = require('./routes/enquiries');
const resourceRoutes = require('./routes/resources');
const adminRoutes = require('./routes/admin');

const app = express();

const isServerless = process.env.VERCEL === '1';
const isProduction = process.env.NODE_ENV === 'production' || isServerless;
const isSecureCookie = isProduction;

const configuredSessionSecret = process.env.SESSION_SECRET
    ? process.env.SESSION_SECRET.trim()
    : '';

if (
    isProduction &&
    (!configuredSessionSecret ||
        configuredSessionSecret.length < 32 ||
        configuredSessionSecret === 'growsphere-development-secret')
) {
    throw new Error(
        'SESSION_SECRET environment variable must be set to a strong secret (at least 32 characters) in production.'
    );
}

const sessionSecret =
    configuredSessionSecret || 'growsphere-development-secret';

app.set('trust proxy', 1);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const sessionStore = new MySQLStore(
    {
        clearExpired: !isServerless,
        checkExpirationInterval: 15 * 60 * 1000,
        expiration: 24 * 60 * 60 * 1000,
        createDatabaseTable: false,
        endConnectionOnClose: false
    },
    db
);

app.use(session({
    secret: sessionSecret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    proxy: isSecureCookie,
    cookie: {
        maxAge: 24 * 60 * 60 * 1000,
        httpOnly: true,
        secure: isSecureCookie,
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

app.use(express.static(path.join(__dirname, 'public')));

async function createTables() {
    await ensureTables(db);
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

if (require.main === module) {
    startServer();
}

module.exports = app;
