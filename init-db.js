require('dotenv').config();

const db = require('./config/db');
const { ensureTables } = require('./db/schema');

async function initDatabase() {
    try {
        await ensureTables(db);
        console.log('GrowSphere database schema initialized successfully');
    } catch (err) {
        console.error('Database initialization failed:', err);
        process.exitCode = 1;
    } finally {
        await db.promise().end();
    }
}

initDatabase();
