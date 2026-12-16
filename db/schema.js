
const TABLE_QUERIES = [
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
        payment_method VARCHAR(50) NOT NULL DEFAULT 'COD',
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
    )`,

    `CREATE TABLE IF NOT EXISTS activity_logs (
        activity_id INT AUTO_INCREMENT PRIMARY KEY,
        user_name VARCHAR(100),
        user_email VARCHAR(100),
        activity_type VARCHAR(100) NOT NULL,
        description TEXT,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,

    `CREATE TABLE IF NOT EXISTS sessions (
        session_id VARBINARY(128) NOT NULL,
        expires INT UNSIGNED NOT NULL,
        data MEDIUMTEXT,
        PRIMARY KEY (session_id)
    ) ENGINE=InnoDB`
];

async function ensureOrderPaymentMethodColumn(promiseDb) {
    const [columns] = await promiseDb.query(
        "SHOW COLUMNS FROM orders LIKE 'payment_method'"
    );

    if (columns.length === 0) {
        await promiseDb.query(
            "ALTER TABLE orders ADD COLUMN payment_method VARCHAR(50) NOT NULL DEFAULT 'COD'"
        );
    }
}

async function ensureTables(db) {
    const promiseDb = db.promise();

    for (const query of TABLE_QUERIES) {
        await promiseDb.query(query);
    }

    await ensureOrderPaymentMethodColumn(promiseDb);
}

module.exports = {
    TABLE_QUERIES,
    ensureTables
};
