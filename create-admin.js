
require('dotenv').config();

const bcrypt = require('bcryptjs');
const db = require('./config/db');

async function createAdmin() {

    const name = process.env.ADMIN_NAME;
    const email = process.env.ADMIN_EMAIL;
    const password = process.env.ADMIN_PASSWORD;

    if (!name || !email || !password) {
        console.log("Please configure admin details in .env");
        process.exit(1);
    }

    try {

        const hashedPassword = await bcrypt.hash(password, 10);

        await db.promise().query(
            `INSERT INTO users
            (name, email, password_hash, role)
            VALUES (?, ?, ?, 'admin')`,
            [name, email.toLowerCase(), hashedPassword]
        );

        console.log("Administrator account created successfully!");

    }
    catch (err) {

        if (err.code === 'ER_DUP_ENTRY') {
            console.log("This administrator email already exists.");
        }
        else {
            console.log("Error creating administrator:", err);
        }

    }
    finally {
        db.end();
    }

}

createAdmin();
