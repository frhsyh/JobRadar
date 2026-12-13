const pool = require('../config/db');
const { runRBES, recommendJobs } = require('../rbes/engine');

// ============================================
// GET /api/matching/rbes/:jobId
// Run RBES analysis for a job WITHOUT applying
// Used by Job Detail page to show skill gap before user applies
// ============================================
exports.getRBESAnalysis = async (req, res) => {
  try {
    const userId = req.user.userId;
    const jobId = req.params.jobId;

    const result = await runRBES(userId, jobId);
    res.json(result);
  } catch (err) {
    console.error('RBES analysis error:', err.message);
    res.status(200).json({
      matchScore: null,
      matched: [],
      missing: [],
      strengthen: [],
      courses: [],
      rulesApplied: null,
      error: 'Skills profile not set up yet.',
    });
  }
};

// ============================================
// GET /api/matching/recommended
// Returns ALL jobs ranked by match % for the user.
// Query: limit, q, location, workType, employmentType, category, source
// ============================================
exports.getRecommendations = async (req, res) => {
  try {
    const userId = req.user.userId;
    const { limit, q, location, workType, employmentType, category, source } = req.query;
    const jobs = await recommendJobs(userId, {
      limit: limit ? parseInt(limit, 10) : 20,
      q: q || undefined,
      location: location || undefined,
      workType: workType || undefined,
      employmentType: employmentType || undefined,
      category: category || undefined,
      source: source || undefined,
    });
    res.json({ jobs });
  } catch (err) {
    console.error('Recommendations error:', err.message);
    // Most likely the profile/skills aren't set up yet — return empty, not a 500
    res.json({ jobs: [], error: 'Set up your profile and skills to see matches.' });
  }
};

// ============================================
// GET /api/matching/compare?ids=1,2,3
// Returns each job's fields + RBES analysis, for side-by-side comparison.
// ============================================
exports.getComparison = async (req, res) => {
  try {
    const ids = (req.query.ids || '')
      .split(',')
      .map((n) => parseInt(n, 10))
      .filter(Boolean)
      .slice(0, 4);

    if (ids.length === 0) return res.json({ jobs: [] });

    const results = [];
    for (const id of ids) {
      const [rows] = await pool.query(
        "SELECT * FROM job_listings WHERE job_id = ? AND source = 'scraped'",
        [id]
      );
      if (rows.length === 0) continue;
      const job = rows[0];

      let a = null;
      try { a = await runRBES(req.user.userId, id); } catch (_) { /* no profile/skills yet */ }

      results.push({
        ...job,
        matchScore: a ? a.matchScore : null,
        skillScore: a ? a.skillScore : null,
        locationScore: a ? a.locationScore : null,
        salaryScore: a ? a.salaryScore : null,
        workTypeScore: a ? a.workTypeScore : null,
        matched: a ? a.matched.map((x) => x.skill_name) : [],
        missing: a ? a.missing.map((x) => x.skill_name) : [],
        strengthen: a ? a.strengthen.map((x) => x.skill_name) : [],
      });
    }
    // preserve the order the user selected
    results.sort((x, y) => ids.indexOf(x.job_id) - ids.indexOf(y.job_id));
    res.json({ jobs: results });
  } catch (err) {
    console.error('getComparison error:', err.message);
    res.status(500).json({ message: 'Error building comparison.' });
  }
};
