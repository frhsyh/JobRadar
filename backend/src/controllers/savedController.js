const pool = require('../config/db');

// GET /api/saved — all jobs this user has saved
exports.getSaved = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT s.applied, s.applied_at, s.saved_at,
              j.job_id, j.title, j.company_name, j.location,
              j.work_type, j.employment_type, j.salary_min, j.salary_max,
              j.source_name, j.source_url
       FROM saved_jobs s
       JOIN job_listings j ON j.job_id = s.job_id
       WHERE s.user_id = ? AND j.source = 'scraped'
       ORDER BY s.saved_at DESC`,
      [req.user.userId]
    );
    res.json({ jobs: rows });
  } catch (err) {
    console.error('getSaved error:', err.message);
    res.status(500).json({ message: 'Error fetching saved jobs.' });
  }
};

// POST /api/saved/:jobId — bookmark a job
exports.saveJob = async (req, res) => {
  try {
    await pool.query(
      'INSERT IGNORE INTO saved_jobs (user_id, job_id) VALUES (?, ?)',
      [req.user.userId, req.params.jobId]
    );
    res.json({ saved: true });
  } catch (err) {
    console.error('saveJob error:', err.message);
    res.status(500).json({ message: 'Error saving job.' });
  }
};

// DELETE /api/saved/:jobId — remove a bookmark
exports.unsaveJob = async (req, res) => {
  try {
    await pool.query(
      'DELETE FROM saved_jobs WHERE user_id = ? AND job_id = ?',
      [req.user.userId, req.params.jobId]
    );
    res.json({ saved: false });
  } catch (err) {
    console.error('unsaveJob error:', err.message);
    res.status(500).json({ message: 'Error removing job.' });
  }
};

// GET /api/saved/:jobId/check — is this job saved?
exports.checkSaved = async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT 1 FROM saved_jobs WHERE user_id = ? AND job_id = ?',
      [req.user.userId, req.params.jobId]
    );
    res.json({ saved: rows.length > 0 });
  } catch (err) {
    console.error('checkSaved error:', err.message);
    res.status(500).json({ message: 'Error checking saved status.' });
  }
};

// PATCH /api/saved/:jobId/applied — user marks/unmarks that they applied
exports.toggleApplied = async (req, res) => {
  try {
    const applied = !!req.body.applied;
    const [result] = await pool.query(
      `UPDATE saved_jobs
       SET applied = ?, applied_at = CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE NULL END
       WHERE user_id = ? AND job_id = ?`,
      [applied ? 1 : 0, applied ? 1 : 0, req.user.userId, req.params.jobId]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Save this job before tracking an application.' });
    }

    const [rows] = await pool.query(
      'SELECT applied_at FROM saved_jobs WHERE user_id = ? AND job_id = ?',
      [req.user.userId, req.params.jobId]
    );
    res.json({ applied, applied_at: rows[0]?.applied_at || null });
  } catch (err) {
    console.error('toggleApplied error:', err.message);
    res.status(500).json({ message: 'Error updating applied status.' });
  }
};
