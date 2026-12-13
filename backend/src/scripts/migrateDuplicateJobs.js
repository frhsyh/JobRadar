require('dotenv').config();
const pool = require('../config/db');
const { canonicalizeSourceUrl } = require('../scrapers/jobIdentity');

async function tableExists(conn, tableName) {
  const [rows] = await conn.query(
    `SELECT 1 FROM information_schema.tables
     WHERE table_schema = DATABASE() AND table_name = ? LIMIT 1`,
    [tableName]
  );
  return rows.length > 0;
}

async function columnExists(conn, tableName, columnName) {
  const [rows] = await conn.query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ? LIMIT 1`,
    [tableName, columnName]
  );
  return rows.length > 0;
}

async function indexExists(conn, tableName, indexName) {
  const [rows] = await conn.query(
    `SELECT 1 FROM information_schema.statistics
     WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ? LIMIT 1`,
    [tableName, indexName]
  );
  return rows.length > 0;
}

async function mergeDuplicate(conn, keepId, duplicateId, availableTables) {
  await conn.query(
    `INSERT IGNORE INTO job_skills (job_id, skill_id, is_mandatory)
     SELECT ?, skill_id, is_mandatory FROM job_skills WHERE job_id = ?`,
    [keepId, duplicateId]
  );

  await conn.query(
    `INSERT IGNORE INTO raw_job_skills (job_id, skill_name, created_at)
     SELECT ?, skill_name, created_at FROM raw_job_skills WHERE job_id = ?`,
    [keepId, duplicateId]
  );

  if (availableTables.has('raw_job_skill_mappings')) {
    await conn.query(
      `INSERT IGNORE INTO raw_job_skill_mappings (raw_skill_id, skill_id)
       SELECT target.raw_skill_id, mapping.skill_id
       FROM raw_job_skills source
       JOIN raw_job_skill_mappings mapping ON mapping.raw_skill_id = source.raw_skill_id
       JOIN raw_job_skills target
         ON target.job_id = ? AND target.skill_name = source.skill_name
       WHERE source.job_id = ?`,
      [keepId, duplicateId]
    );
  }

  await conn.query(
    `UPDATE saved_jobs target
     JOIN saved_jobs source ON source.user_id = target.user_id AND source.job_id = ?
     SET target.applied = GREATEST(target.applied, source.applied),
         target.applied_at = COALESCE(target.applied_at, source.applied_at),
         target.saved_at = LEAST(target.saved_at, source.saved_at)
     WHERE target.job_id = ?`,
    [duplicateId, keepId]
  );
  await conn.query(
    `INSERT IGNORE INTO saved_jobs (user_id, job_id, applied, applied_at, saved_at)
     SELECT user_id, ?, applied, applied_at, saved_at
     FROM saved_jobs WHERE job_id = ?`,
    [keepId, duplicateId]
  );

  if (availableTables.has('applications')) {
    await conn.query(
      `INSERT IGNORE INTO applications
        (user_id, job_id, status, skill_gap_score, missing_skills, applied_at)
       SELECT user_id, ?, status, skill_gap_score, missing_skills, applied_at
       FROM applications WHERE job_id = ?`,
      [keepId, duplicateId]
    );

    if (availableTables.has('skill_gap_results')) {
      await conn.query(
        `INSERT IGNORE INTO skill_gap_results (application_id, skill_id, is_matched)
         SELECT target.application_id, gap.skill_id, gap.is_matched
         FROM applications source
         JOIN skill_gap_results gap ON gap.application_id = source.application_id
         JOIN applications target ON target.user_id = source.user_id AND target.job_id = ?
         WHERE source.job_id = ?`,
        [keepId, duplicateId]
      );
    }
  }

  if (availableTables.has('telegram_job_notifications')) {
    await conn.query(
      `INSERT IGNORE INTO telegram_job_notifications
        (user_id, job_id, telegram_chat_id, match_score, notification_status, created_at)
       SELECT user_id, ?, telegram_chat_id, match_score, notification_status, created_at
       FROM telegram_job_notifications WHERE job_id = ?`,
      [keepId, duplicateId]
    );
  }

  await conn.query('DELETE FROM job_listings WHERE job_id = ?', [duplicateId]);
}

async function migrate() {
  const conn = await pool.getConnection();
  try {
    if (!(await columnExists(conn, 'job_listings', 'canonical_source_url'))) {
      await conn.query(
        'ALTER TABLE job_listings ADD COLUMN canonical_source_url VARCHAR(500) NULL AFTER source_url'
      );
      console.log('Added job_listings.canonical_source_url.');
    }

    const tableNames = [
      'raw_job_skill_mappings', 'applications', 'skill_gap_results',
      'telegram_job_notifications',
    ];
    const availableTables = new Set();
    for (const name of tableNames) {
      if (await tableExists(conn, name)) availableTables.add(name);
    }

    const [jobs] = await conn.query(
      `SELECT job_id, source_name, source_url
       FROM job_listings
       WHERE source_url IS NOT NULL
       ORDER BY job_id`
    );

    const groups = new Map();
    for (const job of jobs) {
      const canonicalUrl = canonicalizeSourceUrl(job.source_url);
      const key = `${job.source_name || ''}\n${canonicalUrl || ''}`;
      if (!groups.has(key)) groups.set(key, { canonicalUrl, jobs: [] });
      groups.get(key).jobs.push(job);
    }

    let removed = 0;
    for (const group of groups.values()) {
      const [keep, ...duplicates] = group.jobs;
      await conn.beginTransaction();
      try {
        await conn.query(
          'UPDATE job_listings SET canonical_source_url = ? WHERE job_id = ?',
          [group.canonicalUrl, keep.job_id]
        );
        for (const duplicate of duplicates) {
          await mergeDuplicate(conn, keep.job_id, duplicate.job_id, availableTables);
          removed++;
        }
        await conn.commit();
      } catch (err) {
        await conn.rollback();
        throw err;
      }
    }

    if (!(await indexExists(conn, 'job_listings', 'uq_job_source_identity'))) {
      await conn.query(
        `ALTER TABLE job_listings
         ADD UNIQUE KEY uq_job_source_identity (source_name, canonical_source_url)`
      );
      console.log('Added unique source identity index.');
    }

    console.log(`Duplicate-job migration complete. Removed ${removed} duplicate row(s).`);
  } finally {
    conn.release();
    await pool.end();
  }
}

migrate().catch((err) => {
  console.error('Duplicate-job migration failed:', err);
  process.exitCode = 1;
});
