require('dotenv').config();

const mysql = require('mysql2');

function buildSslConfig() {
    if (process.env.DB_SSL !== 'true') {
        return undefined;
    }

    const sslConfig = {
        minVersion: 'TLSv1.2',
        rejectUnauthorized: true
    };

    if (process.env.DB_SSL_CA) {
        sslConfig.ca = process.env.DB_SSL_CA.replace(/\\n/g, '\n');
    }

    return sslConfig;
}

const poolConfig = {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT) || 5,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 0,
    connectTimeout: Number(process.env.DB_CONNECT_TIMEOUT) || 10000
};

const ssl = buildSslConfig();
if (ssl) {
    poolConfig.ssl = ssl;
}

const db = mysql.createPool(poolConfig);

module.exports = db;
