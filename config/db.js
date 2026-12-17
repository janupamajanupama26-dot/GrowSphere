
require('dotenv').config();

const mysql = require('mysql2');

// Railway database connection configuration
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

    allowPublicKeyRetrieval: true
};

// Temporary Railway diagnostics
console.log(
    'MYSQL2 VERSION:',
    require('mysql2/package.json').version
);

console.log(
    'PUBLIC KEY RETRIEVAL:',
    poolConfig.allowPublicKeyRetrieval
);

// Create MySQL connection pool
const db = mysql.createPool(poolConfig);

module.exports = db;
