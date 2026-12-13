/**
 * Replace the source skill labels saved for one job and record every
 * catalogue mapping found for each label.
 *
 * entries: [{ name: 'ReactJS', skillIds: [1] }, ...]
 */
async function replaceRawJobSkills(conn, jobId, entries) {
  await conn.query('DELETE FROM raw_job_skills WHERE job_id = ?', [jobId]);

  const seen = new Set();
  for (const entry of entries) {
    const name = String(entry.name || '').replace(/\s+/g, ' ').trim();
    const key = name.toLocaleLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);

    const [result] = await conn.query(
      'INSERT INTO raw_job_skills (job_id, skill_name) VALUES (?, ?)',
      [jobId, name]
    );

    for (const skillId of new Set(entry.skillIds || [])) {
      await conn.query(
        'INSERT IGNORE INTO raw_job_skill_mappings (raw_skill_id, skill_id) VALUES (?, ?)',
        [result.insertId, skillId]
      );
    }
  }
}

module.exports = { replaceRawJobSkills };
