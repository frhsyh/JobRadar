/**
 * ============================================================
 * RULE-BASED EXPERT SYSTEM (RBES) — JobRadar Matching Engine
 * ============================================================
 * Four weighted rule sets produce a 0-100% match:
 *   1. Skill Gap Analysis   (50%)
 *   2. Location Proximity   (20%)
 *   3. Salary Fit           (15%)
 *   4. Work-Type Preference (15%)
 *
 * Exports:
 *   runRBES(userId, jobId)          -> full analysis for ONE job (Job Detail page)
 *   recommendJobs(userId, options)  -> ALL jobs ranked by match % (Dashboard/Radar)
 * ============================================================
 */
const pool = require('../config/db');

const WEIGHTS = { skill: 0.5, location: 0.2, salary: 0.15, workType: 0.15 };

// ---------- RULE SET 1: Skill Gap Analysis ----------
function analyzeSkillGap(userSkillIds, jobSkills) {
  if (jobSkills.length === 0) {
    return { skillScore: 50, matched: [], missing: [], strengthen: [] };
  }
  const matched = [], missing = [], strengthen = [];
  for (const js of jobSkills) {
    const has = userSkillIds.includes(js.skill_id);
    const entry = { skill_id: js.skill_id, skill_name: js.skill_name, is_matched: has };
    if (has) matched.push(entry);
    else if (js.is_mandatory) missing.push(entry);
    else strengthen.push(entry);
  }
  const mandatory = jobSkills.filter((s) => s.is_mandatory);
  const mandMatched = matched.filter((s) => mandatory.some((m) => m.skill_id === s.skill_id)).length;

  // Employer-confirmed required skills drive the score directly. When nothing
  // is confirmed mandatory (role-inferred/estimated skills only), still score
  // off real overlap against those estimated skills — a flat neutral score
  // here would rate 0-of-3 matched skills identically to 3-of-3.
  const skillScore = mandatory.length
    ? (mandMatched / mandatory.length) * 100
    : (matched.length / jobSkills.length) * 100;
  return { skillScore: Math.round(skillScore), matched, missing, strengthen };
}

// ---------- RULE SET 2: Location Proximity ----------
function calculateLocationScore(userLocation, jobLocation) {
  if (!userLocation || !jobLocation) return 50;
  const norm = (s) => s.toLowerCase().trim();
  const u = norm(userLocation), j = norm(jobLocation);
  if (u === j) return 100;
  if (u.includes(j) || j.includes(u)) return 80;
  const groups = [
    ['selangor', 'shah alam', 'petaling jaya', 'subang', 'klang', 'cyberjaya'],
    ['kuala lumpur', 'wp kuala lumpur', 'kl'],
    ['penang', 'pulau pinang', 'georgetown'],
    ['johor', 'johor bahru', 'jb', 'pasir gudang'],
    ['perak', 'ipoh'],
    ['sabah', 'kota kinabalu'],
    ['sarawak', 'kuching', 'miri'],
  ];
  for (const g of groups) {
    if (g.some((k) => u.includes(k)) && g.some((k) => j.includes(k))) return 70;
  }
  return 30;
}

// ---------- RULE SET 3: Salary Fit ----------
function calculateSalaryScore(expectedMin, jobMin, jobMax) {
  if (!expectedMin) return 60;
  if (!jobMin && !jobMax) return 50;
  const top = jobMax || jobMin;
  if (top >= expectedMin) return 100;
  if (top >= expectedMin * 0.8) return 70;
  if (top >= expectedMin * 0.6) return 45;
  return 25;
}

// ---------- RULE SET 4: Work-Type Preference ----------
function calculateWorkTypeScore(preferred, jobType) {
  if (!preferred || !jobType) return 60;
  if (preferred === jobType) return 100;
  if (preferred === 'Hybrid' || jobType === 'Hybrid') return 70;
  return 40;
}

// ---------- Core scorer (shared by both exports) ----------
function computeScores(profile, userSkillIds, job, jobSkills) {
  const { skillScore, matched, missing, strengthen } = analyzeSkillGap(userSkillIds, jobSkills);
  const locationScore = calculateLocationScore(profile.preferred_location, job.location);
  const salaryScore = calculateSalaryScore(profile.expected_salary_min, job.salary_min, job.salary_max);
  const workTypeScore = calculateWorkTypeScore(profile.preferred_work_type, job.work_type);
  const matchScore = Math.round(
    skillScore * WEIGHTS.skill +
    locationScore * WEIGHTS.location +
    salaryScore * WEIGHTS.salary +
    workTypeScore * WEIGHTS.workType
  );
  return { matchScore, skillScore, locationScore, salaryScore, workTypeScore, matched, missing, strengthen };
}

// ---------- Loader: user profile + their skill ids ----------
async function loadProfile(userId) {
  const [rows] = await pool.query(
    `SELECT p.*, u.full_name FROM user_profiles p
     JOIN users u ON u.user_id = p.user_id WHERE p.user_id = ?`,
    [userId]
  );
  if (rows.length === 0) throw new Error('User profile not found.');
  const profile = rows[0];
  const [skillRows] = await pool.query(
    'SELECT skill_id FROM user_skills WHERE profile_id = ?', [profile.profile_id]
  );
  const [employmentRows] = await pool.query(
    'SELECT employment_type FROM user_employment_preferences WHERE profile_id = ?',
    [profile.profile_id]
  );
  return {
    profile,
    userSkillIds: skillRows.map((r) => r.skill_id),
    preferredEmploymentTypes: employmentRows.map((r) => r.employment_type),
  };
}

// ============================================================
// runRBES — full analysis for ONE job (Job Detail page)
// ============================================================
async function runRBES(userId, jobId) {
  const { profile, userSkillIds } = await loadProfile(userId);

  const [jobRows] = await pool.query('SELECT * FROM job_listings WHERE job_id = ?', [jobId]);
  if (jobRows.length === 0) throw new Error('Job not found.');
  const job = jobRows[0];

  const [storedJobSkills] = await pool.query(
    `SELECT js.skill_id, js.is_mandatory, s.skill_name, s.category
     FROM job_skills js JOIN skills s ON s.skill_id = js.skill_id
     WHERE js.job_id = ?`,
    [jobId]
  );

  let jobSkills = storedJobSkills;
  let skillsAreEstimated = false;
  if (job.source === 'scraped') {
    const [rawRows] = await pool.query(
      `SELECT DISTINCT r.raw_skill_id, m.skill_id, s.skill_name, s.category
       FROM raw_job_skills r
       LEFT JOIN raw_job_skill_mappings m ON m.raw_skill_id = r.raw_skill_id
       LEFT JOIN skills s ON s.skill_id = m.skill_id
       WHERE r.job_id = ?`,
      [jobId]
    );

    if (rawRows.length > 0) {
      // A real source skill section exists: ignore every inferred job skill.
      jobSkills = [...new Map(
        rawRows
          .filter((row) => row.skill_id)
          .map((row) => [row.skill_id, { ...row, is_mandatory: 1 }])
      ).values()];
    } else {
      // No source skills were captured: retain inferred skills as guidance only.
      jobSkills = storedJobSkills.map((skill) => ({ ...skill, is_mandatory: 0 }));
      skillsAreEstimated = true;
    }
  }

  const scores = computeScores(profile, userSkillIds, job, jobSkills);
  const missingSkillNames = scores.missing.map((s) => s.skill_name).join(', ');

  // Course recommendations for gap skills
  const gapSkillIds = [...scores.missing, ...scores.strengthen].map((s) => s.skill_id);
  let courses = [];
  if (gapSkillIds.length > 0) {
    const [courseRows] = await pool.query(
      `SELECT cr.*, s.skill_name FROM course_recommendations cr
       JOIN skills s ON s.skill_id = cr.skill_id WHERE cr.skill_id IN (?)`,
      [gapSkillIds]
    );
    courses = courseRows;
  }

  return {
    ...scores,
    skillsAreEstimated,
    missingSkillNames,
    courses,
    rulesApplied: {
      skillGap: `${scores.matched.length}/${jobSkills.length} required skills matched`,
      location: `Location match: ${scores.locationScore}% (${profile.preferred_location || 'unknown'} vs ${job.location || 'unknown'})`,
      salary: `Salary fit: ${scores.salaryScore}% (expected from RM ${profile.expected_salary_min || '—'})`,
      workType: `Work-type fit: ${scores.workTypeScore}% (prefers ${profile.preferred_work_type || 'any'}, job is ${job.work_type})`,
    },
  };
}

// ============================================================
// recommendJobs — ALL jobs ranked by match % for this user
// options: { limit=20, q, location, workType, employmentType, category, source, candidateCap=500 }
// ============================================================
async function recommendJobs(userId, options = {}) {
  const { limit = 20, q, location, workType, employmentType, category, source, candidateCap = 500 } = options;
  const { profile, userSkillIds, preferredEmploymentTypes } = await loadProfile(userId);

  // Candidate jobs (apply optional filters, cap the pool for speed)
  const conds = ["source = 'scraped'"], params = [];
  if (q) { conds.push('(title LIKE ? OR company_name LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
  if (location) { conds.push('location LIKE ?'); params.push(`%${location}%`); }
  if (workType) { conds.push('work_type = ?'); params.push(workType); }
  const effectiveEmploymentTypes = employmentType === 'All'
    ? []
    : employmentType
      ? [employmentType]
      : preferredEmploymentTypes;
  if (effectiveEmploymentTypes.length > 0) {
    conds.push('employment_type IN (?)');
    params.push(effectiveEmploymentTypes);
  }
  if (category) { conds.push('category = ?'); params.push(category); }
  if (source) {
    conds.push('source_name = ?');
    params.push(source);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  const [jobs] = await pool.query(
    `SELECT * FROM job_listings ${where} ORDER BY created_at DESC LIMIT ?`,
    [...params, candidateCap]
  );
  if (jobs.length === 0) return [];

  // One query for all job_skills, grouped by job_id
  const jobIds = jobs.map((j) => j.job_id);
  const [skillRows] = await pool.query(
    `SELECT js.job_id, js.skill_id, js.is_mandatory, s.skill_name, s.category
     FROM job_skills js JOIN skills s ON s.skill_id = js.skill_id
     WHERE js.job_id IN (?)`,
    [jobIds]
  );
  const skillsByJob = {};
  for (const r of skillRows) (skillsByJob[r.job_id] ||= []).push(r);

  const [rawSkillRows] = await pool.query(
    `SELECT DISTINCT r.job_id, r.raw_skill_id, m.skill_id, s.skill_name, s.category
     FROM raw_job_skills r
     LEFT JOIN raw_job_skill_mappings m ON m.raw_skill_id = r.raw_skill_id
     LEFT JOIN skills s ON s.skill_id = m.skill_id
     WHERE r.job_id IN (?)`,
    [jobIds]
  );
  const jobsWithRawSkills = new Set(rawSkillRows.map((row) => row.job_id));
  const mappedRawSkillsByJob = {};
  for (const row of rawSkillRows) {
    if (!row.skill_id) continue;
    const mapped = (mappedRawSkillsByJob[row.job_id] ||= []);
    if (!mapped.some((skill) => skill.skill_id === row.skill_id)) {
      mapped.push({ ...row, is_mandatory: 1 });
    }
  }

  // Score every candidate, attach match fields
  const scored = jobs.map((job) => {
    let scoringSkills = skillsByJob[job.job_id] || [];
    if (job.source === 'scraped') {
      scoringSkills = jobsWithRawSkills.has(job.job_id)
        ? (mappedRawSkillsByJob[job.job_id] || [])
        : scoringSkills.map((skill) => ({ ...skill, is_mandatory: 0 }));
    }
    const s = computeScores(profile, userSkillIds, job, scoringSkills);
    return {
      ...job,
      matchScore: s.matchScore,
      skillScore: s.skillScore,
      locationScore: s.locationScore,
      salaryScore: s.salaryScore,
      workTypeScore: s.workTypeScore,
      missingSkillNames: s.missing.map((m) => m.skill_name).join(', '),
    };
  });

  scored.sort((a, b) => b.matchScore - a.matchScore);
  return scored.slice(0, limit);
}

module.exports = { runRBES, recommendJobs };
