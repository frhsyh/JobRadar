require('dotenv').config();
const pool = require('../config/db');

async function tableExists(conn, tableName) {
  const [rows] = await conn.query(
    `SELECT 1
     FROM information_schema.tables
     WHERE table_schema = DATABASE() AND table_name = ?
     LIMIT 1`,
    [tableName]
  );
  return rows.length > 0;
}

async function columnExists(conn, tableName, columnName) {
  const [rows] = await conn.query(
    `SELECT 1
     FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?
     LIMIT 1`,
    [tableName, columnName]
  );
  return rows.length > 0;
}

async function migrate() {
  const conn = await pool.getConnection();
  try {
    if (!(await columnExists(conn, 'saved_jobs', 'applied_at'))) {
      await conn.query('ALTER TABLE saved_jobs ADD COLUMN applied_at TIMESTAMP NULL AFTER applied');
      console.log('Added saved_jobs.applied_at.');
    }

    if (await tableExists(conn, 'applications')) {
      const [result] = await conn.query(
        `INSERT INTO saved_jobs (user_id, job_id, applied, applied_at, saved_at)
         SELECT a.user_id, a.job_id, 1, a.applied_at, a.applied_at
         FROM applications a
         JOIN job_listings j ON j.job_id = a.job_id
         WHERE j.source = 'scraped'
         ON DUPLICATE KEY UPDATE
           applied = 1,
           applied_at = COALESCE(saved_jobs.applied_at, VALUES(applied_at))`
      );
      console.log(`Migrated external application tracking (${result.affectedRows} affected rows).`);
    }

    console.log('External application tracking migration complete.');
  } finally {
    conn.release();
    await pool.end();
  }
}

migrate().catch((err) => {
  console.error('External application tracking migration failed:', err);
  process.exitCode = 1;
});
