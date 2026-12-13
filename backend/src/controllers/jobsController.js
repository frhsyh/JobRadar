const pool = require('../config/db');

// GET /api/jobs/sources — sources currently represented by scraped listings
exports.getJobSources = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT DISTINCT source_name
       FROM job_listings
       WHERE source = 'scraped'
         AND source_name IS NOT NULL
         AND TRIM(source_name) <> ''
       ORDER BY source_name`
    );
    res.json({ sources: rows.map((row) => row.source_name) });
  } catch (err) {
    console.error('Get job sources error:', err);
    res.status(500).json({ message: 'Server error fetching job sources.' });
  }
};

// ============================================
// GET /api/jobs
// Query params: q, workType, employmentType, location, category, source, page, limit
// ============================================
exports.getJobs = async (req, res) => {
  try {
    const { q, workType, employmentType, location, category, source, page = 1, limit = 20 } = req.query;

    const conditions = [];
    const params = [];

    if (q) {
      conditions.push('(title LIKE ? OR company_name LIKE ?)');
      params.push(`%${q}%`, `%${q}%`);
    }
    if (workType) {
      conditions.push('work_type = ?');
      params.push(workType);
    }
    if (employmentType) {
      conditions.push('employment_type = ?');
      params.push(employmentType);
    }
    if (location) {
      conditions.push('location LIKE ?');
      params.push(`%${location}%`);
    }
    if (category) {
      conditions.push('category = ?');
      params.push(category);
    }
    // JobRadar only aggregates external listings; legacy internal jobs are hidden.
    conditions.push("source = 'scraped'");
    if (source) {
      conditions.push('source_name = ?');
      params.push(source);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const offset = (Math.max(parseInt(page), 1) - 1) * parseInt(limit);

    const [rows] = await pool.query(
      `SELECT * FROM job_listings ${whereClause}
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM job_listings ${whereClause}`,
      params
    );

    res.json({
      jobs: rows,
      total: countRows[0].total,
      page: parseInt(page),
      limit: parseInt(limit),
    });
  } catch (err) {
    console.error('Get jobs error:', err);
    res.status(500).json({ message: 'Server error fetching jobs.' });
  }
};

// ============================================
// GET /api/jobs/:id
// ============================================
exports.getJobById = async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT * FROM job_listings WHERE job_id = ? AND source = 'scraped'",
      [req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Job not found.' });
    }

    const [sourceSkills] = await pool.query(
      `SELECT r.raw_skill_id, r.skill_name,
              COUNT(m.skill_id) > 0 AS is_catalogued,
              GROUP_CONCAT(DISTINCT s.skill_name ORDER BY s.skill_name SEPARATOR ', ') AS catalogue_matches
       FROM raw_job_skills r
       LEFT JOIN raw_job_skill_mappings m ON m.raw_skill_id = r.raw_skill_id
       LEFT JOIN skills s ON s.skill_id = m.skill_id
       WHERE r.job_id = ?
       GROUP BY r.raw_skill_id, r.skill_name
       ORDER BY r.raw_skill_id`,
      [req.params.id]
    );

    res.json({ job: { ...rows[0], source_skills: sourceSkills } });
  } catch (err) {
    console.error('Get job error:', err);
    res.status(500).json({ message: 'Server error fetching job.' });
  }
};
