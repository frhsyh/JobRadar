require('dotenv').config();
const fs = require('fs');
const path = require('path');
const pool = require('../config/db');

async function run() {
  const migrationPath = path.join(__dirname, '../../sql/add_user_employment_preferences.sql');
  const statements = fs.readFileSync(migrationPath, 'utf8')
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);

  try {
    for (const statement of statements) await pool.query(statement);
    const [rows] = await pool.query('SELECT COUNT(*) AS preferences FROM user_employment_preferences');
    console.log('Employment preferences migration completed.', rows[0]);
  } finally {
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Employment preferences migration failed:', err.message);
  process.exitCode = 1;
});
