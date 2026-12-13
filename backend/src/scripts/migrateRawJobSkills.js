require('dotenv').config();
const fs = require('fs');
const path = require('path');
const pool = require('../config/db');

async function run() {
  const migrationPath = path.join(__dirname, '../../sql/add_raw_job_skills.sql');
  const statements = fs.readFileSync(migrationPath, 'utf8')
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);

  try {
    for (const statement of statements) await pool.query(statement);
    const [counts] = await pool.query(
      `SELECT (SELECT COUNT(*) FROM raw_job_skills) AS rawSkills,
              (SELECT COUNT(*) FROM raw_job_skill_mappings) AS mappings`
    );
    console.log('Raw job skills migration completed.', counts[0]);
  } finally {
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Raw job skills migration failed:', err.message);
  process.exitCode = 1;
});
