
require('dotenv').config();

const mysql = require('mysql2');

const poolConfig = {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,

    waitForConnections: true,
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT) || 5,
    queueLimit: 0,

    enableKeepAlive: true,
    keepAliveInitialDelay: 0,
    connectTimeout: 20000,

    // Allow MySQL 8+ authentication over Railway's private network
    allowPublicKeyRetrieval: true
};

const db = mysql.createPool(poolConfig);

module.exports = db;
