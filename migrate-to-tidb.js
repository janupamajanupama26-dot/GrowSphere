
require('dotenv').config();

const fs = require('fs');
const mysql = require('mysql2/promise');

const TABLES_IN_ORDER = [
    { name: 'users', pk: 'user_id' },
    { name: 'businesses', pk: 'business_id' },
    { name: 'products', pk: 'product_id' },
    { name: 'orders', pk: 'order_id' },
    { name: 'order_items', pk: 'order_item_id' },
    { name: 'enquiries', pk: 'enquiry_id' },
    { name: 'learning_resources', pk: 'resource_id' },
    { name: 'activity_logs', pk: 'activity_id' }
];

function buildTidbSslConfig() {
    const ssl = {
        minVersion: 'TLSv1.2',
        rejectUnauthorized: true
    };

    const ca = process.env.TIDB_SSL_CA
        ? process.env.TIDB_SSL_CA.trim()
        : '';

    if (ca) {
        if (!ca.includes('-----BEGIN') && fs.existsSync(ca)) {
            ssl.ca = fs.readFileSync(ca, 'utf8');
        } else {
            ssl.ca = ca.replace(/\\n/g, '\n');
        }
    }

    return ssl;
}

async function getColumnMetadata(conn, tableName) {
    const [rows] = await conn.query(
        'SHOW COLUMNS FROM ??',
        [tableName]
    );

    return rows.map(row => ({
        name: row.Field,
        nullable: row.Null === 'YES',
        defaultValue: row.Default,
        extra: String(row.Extra || '').toLowerCase()
    }));
}

function resolveTransferColumns(tableName, sourceMeta, targetMeta) {
    const sourceNames = sourceMeta.map(c => c.name);

    const common = sourceNames.filter(name =>
        targetMeta.some(c => c.name === name)
    );

    const skipped = sourceNames.filter(name =>
        !targetMeta.some(c => c.name === name)
    );

    const targetOnly = targetMeta.filter(c =>
        !sourceNames.includes(c.name)
    );

    const incompatible = targetOnly.filter(c =>
        !c.nullable &&
        c.defaultValue === null &&
        !c.extra.includes('auto_increment')
    );

    if (incompatible.length) {
        throw new Error(
            `Required destination columns missing in source (${tableName}): ` +
            incompatible.map(c => c.name).join(', ')
        );
    }

    if (skipped.length) {
        console.log(
            `Skipping source-only columns in ${tableName}: ${skipped.join(', ')}`
        );
    }

    if (targetOnly.length) {
        console.log(
            `Destination-only columns in ${tableName}: ` +
            targetOnly.map(c => c.name).join(', ')
        );
    }

    return common;
}

async function ensureDestinationEmpty(conn, database) {
    const [tables] = await conn.query(
        `SELECT TABLE_NAME
         FROM information_schema.tables
         WHERE TABLE_SCHEMA = ?`,
        [database]
    );

    const available = new Set(
        tables.map(t => t.TABLE_NAME)
    );

    for (const { name } of TABLES_IN_ORDER) {
        if (!available.has(name)) {
            throw new Error(
                `Destination table "${name}" is missing. Run init-db.js first.`
            );
        }
    }

    const nonEmpty = [];

    for (const { name } of TABLES_IN_ORDER) {
        const [[row]] = await conn.query(
            'SELECT COUNT(*) AS total FROM ??',
            [name]
        );

        const count = Number(row.total);

        if (count > 0) {
            nonEmpty.push(`${name} (${count} rows)`);
        }
    }

    if (nonEmpty.length) {
        throw new Error(
            'Migration stopped. Destination tables are not empty: ' +
            nonEmpty.join(', ')
        );
    }

    console.log(
        'Destination check passed: all 8 application tables are empty.'
    );
}

async function verifyRows(conn, sourceIds) {
    console.log('\nVerifying destination records...');

    for (const { name, pk } of TABLES_IN_ORDER) {
        const expectedIds = sourceIds.get(name);

        const [rows] = await conn.query(
            'SELECT ?? FROM ?? ORDER BY ?? ASC',
            [pk, name, pk]
        );

        const actualIds = rows.map(row =>
            String(row[pk])
        );

        const matches =
            expectedIds.length === actualIds.length &&
            expectedIds.every((id, index) =>
                id === actualIds[index]
            );

        console.log(
            `${name}: ${matches ? 'MATCH' : 'MISMATCH'} ` +
            `(${expectedIds.length} source, ${actualIds.length} destination)`
        );

        if (!matches) {
            throw new Error(
                `Record ID verification failed for ${name}.`
            );
        }
    }
}

async function migrate() {
    const required = [
        'DB_HOST',
        'DB_USER',
        'DB_NAME',
        'TIDB_HOST',
        'TIDB_USER',
        'TIDB_PASSWORD'
    ];

    const missing = required.filter(key =>
        process.env[key] === undefined ||
        process.env[key].trim() === ''
    );

    if (missing.length) {
        throw new Error(
            `Missing environment variables: ${missing.join(', ')}`
        );
    }

    const tidbDatabase = process.env.TIDB_NAME || 'growsphere';

    let source;
    let target;

    let targetTransactionStarted = false;
    let committed = false;

    try {
        console.log('Connecting to local source database...');

        // Separate source connection.
        // This script uses it only for SELECT and SHOW operations.
        source = await mysql.createConnection({
            host: process.env.DB_HOST,
            port: Number(process.env.DB_PORT || 3306),
            user: process.env.DB_USER,
            password: process.env.DB_PASSWORD || '',
            database: process.env.DB_NAME
        });

        console.log(
            'Local source connected. Source operations are SELECT/SHOW only.'
        );

        console.log('Connecting to TiDB Cloud...');

        target = await mysql.createConnection({
            host: process.env.TIDB_HOST,
            port: Number(process.env.TIDB_PORT || 4000),
            user: process.env.TIDB_USER,
            password: process.env.TIDB_PASSWORD,
            database: tidbDatabase,
            ssl: buildTidbSslConfig()
        });

        console.log('TiDB connected successfully.');

        // Check all destination application tables before copying.
        await ensureDestinationEmpty(target, tidbDatabase);

        const sourceIds = new Map();

        // Only the destination is placed in a write transaction.
        await target.beginTransaction();
        targetTransactionStarted = true;

        for (const { name, pk } of TABLES_IN_ORDER) {
            console.log(`\nCopying ${name}...`);

            const sourceMeta = await getColumnMetadata(
                source,
                name
            );

            const targetMeta = await getColumnMetadata(
                target,
                name
            );

            const columns = resolveTransferColumns(
                name,
                sourceMeta,
                targetMeta
            );

            if (!columns.includes(pk)) {
                throw new Error(
                    `Primary key ${pk} is missing from ${name}.`
                );
            }

            // Read source records only.
            const [rows] = await source.query(
                'SELECT ?? FROM ?? ORDER BY ?? ASC',
                [columns, name, pk]
            );

            const ids = rows.map(row =>
                String(row[pk])
            );

            sourceIds.set(name, ids);

            // Write records only to TiDB.
            if (rows.length > 0) {
                const values = rows.map(row =>
                    columns.map(col => row[col])
                );

                await target.query(
                    'INSERT INTO ?? (??) VALUES ?',
                    [name, columns, values]
                );
            }

            console.log(`${name}: ${rows.length} rows copied.`);
        }

        // Verify destination IDs before committing.
        await verifyRows(target, sourceIds);

        await target.commit();
        targetTransactionStarted = false;
        committed = true;

        console.log(
            '\nDATA MIGRATION COMMITTED SUCCESSFULLY.'
        );

        console.log(
            'All 8 application tables passed record-ID verification.'
        );

        console.log(
            'The local source database was not written to.'
        );

    } catch (err) {
        if (targetTransactionStarted && target) {
            try {
                await target.rollback();
                console.error('TiDB transaction rolled back.');
            } catch (rollbackError) {
                console.error(
                    'TiDB rollback error:',
                    rollbackError.message
                );
            }
        }

        if (committed) {
            console.error(
                'Data was already committed. Do not rerun the migration.'
            );
        } else {
            console.error(
                'Migration stopped:',
                err.message
            );
        }

        process.exitCode = 1;

    } finally {
        if (source) {
            await source.end();
        }

        if (target) {
            await target.end();
        }
    }
}

migrate();
