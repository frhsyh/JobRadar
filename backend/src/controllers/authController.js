const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');

const cleanEmail = (email = '') => email.trim().toLowerCase();
const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Contract', 'Internship'];
const WORK_TYPES = ['Remote', 'Hybrid', 'On-site'];
const LOCATIONS = [
  'Selangor', 'Kuala Lumpur', 'Penang', 'Johor', 'Perak', 'Sabah', 'Sarawak',
  'Melaka', 'Negeri Sembilan', 'Pahang', 'Kedah', 'Kelantan', 'Terengganu',
  'Perlis', 'Putrajaya', 'Labuan',
];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const cleanEmploymentTypes = (values) => Array.isArray(values)
  ? [...new Set(values.filter((value) => EMPLOYMENT_TYPES.includes(value)))]
  : [];

const validateAccountFields = ({ fullName, email, password, requirePassword = false }) => {
  const cleanName = typeof fullName === 'string' ? fullName.trim() : '';
  const cleanAddress = typeof email === 'string' ? cleanEmail(email) : '';

  if (!cleanName || !cleanAddress || (requirePassword && !password)) {
    return { error: requirePassword ? 'Missing required account fields.' : 'Name and email are required.' };
  }
  if (cleanName.length > 100) return { error: 'Full name must be 100 characters or fewer.' };
  if (cleanAddress.length > 150) return { error: 'Email must be 150 characters or fewer.' };
  if (!EMAIL_PATTERN.test(cleanAddress)) return { error: 'Enter a valid email address.' };
  if (requirePassword && (typeof password !== 'string' || password.length < 8)) {
    return { error: 'Password must be at least 8 characters.' };
  }
  if (typeof password === 'string' && password.length > 128) {
    return { error: 'Password must be 128 characters or fewer.' };
  }

  return { fullName: cleanName, email: cleanAddress };
};

const parseSalary = (value) => {
  if (value === '' || value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 2147483647
    ? parsed
    : undefined;
};

const validatePreferences = ({ workType, location, salaryMin, salaryMax, employmentTypes }) => {
  if (!WORK_TYPES.includes(workType)) return { error: 'Preferred work arrangement is invalid.' };
  if (!LOCATIONS.includes(location)) return { error: 'Preferred location is invalid.' };

  const minimum = parseSalary(salaryMin);
  const maximum = parseSalary(salaryMax);
  if (minimum === undefined || maximum === undefined) {
    return { error: 'Salary values must be non-negative whole numbers.' };
  }
  if (minimum !== null && maximum !== null && minimum > maximum) {
    return { error: 'Minimum salary cannot be greater than maximum salary.' };
  }

  if (!Array.isArray(employmentTypes)) {
    return { error: 'Employment types must be an array.' };
  }
  const selectedEmploymentTypes = cleanEmploymentTypes(employmentTypes);
  if (selectedEmploymentTypes.length !== new Set(employmentTypes).size) {
    return { error: 'One or more employment types are invalid.' };
  }

  return { minimum, maximum, selectedEmploymentTypes };
};

const generateToken = (user) =>
  jwt.sign(
    {
      userId: user.user_id,
      role: user.role,
    },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN,
    }
  );

// ============================================
// POST /api/auth/check-email
// ============================================
exports.checkEmail = async (req, res) => {
  try {
    const email = cleanEmail(req.body.email);

    if (!email) {
      return res.status(400).json({
        message: 'Email is required.',
      });
    }

    const [rows] = await pool.query(
      `SELECT user_id
       FROM users
       WHERE LOWER(email) = ?
       LIMIT 1`,
      [email]
    );

    return res.json({
      exists: rows.length > 0,
    });
  } catch (err) {
    console.error('Check email error:', err);

    return res.status(500).json({
      message: 'Unable to check email.',
    });
  }
};

// ============================================
// POST /api/auth/register
// Account info + job preferences
// ============================================
exports.register = async (req, res) => {
  let conn;
  let transactionStarted = false;

  try {
    conn = await pool.getConnection();

    const {
      fullName,
      password,
      workType,
      preferredLocation,
      salaryMin,
      salaryMax,
      employmentTypes,
      skillIds,
    } = req.body;

    const accountValidation = validateAccountFields({
      fullName,
      email: req.body.email,
      password,
      requirePassword: true,
    });
    if (accountValidation.error) {
      return res.status(400).json({ message: accountValidation.error });
    }
    const { fullName: cleanFullName, email } = accountValidation;

    const preferenceValidation = validatePreferences({
      workType,
      location: preferredLocation,
      salaryMin,
      salaryMax,
      employmentTypes,
    });
    if (preferenceValidation.error) {
      return res.status(400).json({ message: preferenceValidation.error });
    }
    const {
      minimum: cleanSalaryMin,
      maximum: cleanSalaryMax,
      selectedEmploymentTypes,
    } = preferenceValidation;

    if (!Array.isArray(skillIds)) {
      return res.status(400).json({
        message: 'Please select your skills and languages.',
      });
    }

    const normalizedSkillIds = skillIds.map((id) => Number(id));
    if (normalizedSkillIds.some((id) => !Number.isInteger(id) || id <= 0)) {
      return res.status(400).json({ message: 'One or more selected skills are invalid.' });
    }
    const uniqueSkillIds = [...new Set(normalizedSkillIds)];
    if (uniqueSkillIds.length === 0) {
      return res.status(400).json({
        message: 'Please select at least one skill.',
      });
    }

    await conn.beginTransaction();
    transactionStarted = true;

    // Email identity is case-insensitive and stored in lowercase.
    const [existing] = await conn.query(
      `SELECT user_id
       FROM users
       WHERE LOWER(email) = ?
       LIMIT 1`,
      [email]
    );

    if (existing.length > 0) {
      await conn.rollback();
      transactionStarted = false;

      return res.status(409).json({
        message: 'An account with this email already exists.',
      });
    }

    // Confirm all selected skill IDs exist in the catalogue
    const [validSkills] = await conn.query(
      `SELECT skill_id, category
       FROM skills
       WHERE skill_id IN (?)`,
      [uniqueSkillIds]
    );

    if (validSkills.length !== uniqueSkillIds.length) {
      await conn.rollback();
      transactionStarted = false;

      return res.status(400).json({
        message: 'One or more selected skills are invalid.',
      });
    }

    const hasCareerSkill = validSkills.some(
      (skill) => skill.category !== 'Languages'
    );

    const hasLanguageSkill = validSkills.some(
      (skill) => skill.category === 'Languages'
    );

    if (!hasCareerSkill || !hasLanguageSkill) {
      await conn.rollback();
      transactionStarted = false;

      return res.status(400).json({
        message: 'Select at least one career skill and one language.',
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    // Create user
    const [userResult] = await conn.query(
      `INSERT INTO users
        (full_name, email, password_hash, role)
       VALUES (?, ?, ?, 'job_seeker')`,
      [cleanFullName, email, passwordHash]
    );

    const userId = userResult.insertId;

    const completionItems = [
      Boolean(preferredLocation),
      cleanSalaryMin !== null,
      cleanSalaryMax !== null,
      uniqueSkillIds.length > 0,
    ];

    const completedItems = completionItems.filter(Boolean).length;

    const profileCompletion = Math.round(
      60 + (completedItems / completionItems.length) * 40
    );

    // Create user profile
    const [profileResult] = await conn.query(
      `INSERT INTO user_profiles
        (
          user_id,
          preferred_work_type,
          preferred_location,
          expected_salary_min,
          expected_salary_max,
          profile_completion
        )
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        userId,
        workType,
        preferredLocation,
        cleanSalaryMin,
        cleanSalaryMax,
        profileCompletion,
      ]
    );

    const profileId = profileResult.insertId;

    // Save selected skills and languages
    const userSkillValues = uniqueSkillIds.map((skillId) => [
      profileId,
      skillId,
    ]);

    await conn.query(
      `INSERT INTO user_skills
        (profile_id, skill_id)
       VALUES ?`,
      [userSkillValues]
    );

    if (selectedEmploymentTypes.length > 0) {
      await conn.query(
        `INSERT INTO user_employment_preferences (profile_id, employment_type) VALUES ?`,
        [selectedEmploymentTypes.map((employmentType) => [profileId, employmentType])]
      );
    }

    await conn.commit();
    transactionStarted = false;

    const token = generateToken({
      user_id: userId,
      role: 'job_seeker',
    });

    return res.status(201).json({
      message: 'Account created successfully.',
      token,
      user: {
        id: userId,
        fullName: cleanFullName,
        email,
        role: 'job_seeker',
      },
    });
  } catch (err) {
    if (conn && transactionStarted) {
      await conn.rollback();
    }

    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        message: 'Email already registered.',
      });
    }

    console.error('Register error:', err);

    return res.status(500).json({
      message: 'Server error during registration.',
    });
  } finally {
    if (conn) {
      conn.release();
    }
  }
};

// ============================================
// POST /api/auth/login
// ============================================
exports.login = async (req, res) => {
  try {
    const email = cleanEmail(req.body.email);
    const { password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message: 'Email and password are required.',
      });
    }

    const [rows] = await pool.query(
      `SELECT *
       FROM users
       WHERE LOWER(email) = ?
       LIMIT 1`,
      [email]
    );

    if (rows.length === 0) {
      return res.status(401).json({
        message: 'Invalid email or password.',
      });
    }

    const user = rows[0];

    const match = await bcrypt.compare(
      password,
      user.password_hash
    );

    if (!match) {
      return res.status(401).json({
        message: 'Invalid email or password.',
      });
    }

    // Gradually normalize legacy mixed-case records after successful authentication.
    if (user.email !== email) {
      await pool.query('UPDATE users SET email = ? WHERE user_id = ?', [email, user.user_id]);
    }

    const token = generateToken(user);

    return res.json({
      message: 'Login successful.',
      token,
      user: {
        id: user.user_id,
        fullName: user.full_name,
        email,
        role: user.role,
      },
    });
  } catch (err) {
    console.error('Login error:', err);

    return res.status(500).json({
      message: 'Server error during login.',
    });
  }
};

// ============================================
// PUT /api/auth/profile
// Update job preferences
// ============================================
exports.updateProfile = async (req, res) => {
  let conn;
  try {
    const {
      preferred_work_type,
      preferred_location,
      expected_salary_min,
      expected_salary_max,
      employment_types,
    } = req.body;

    const preferenceValidation = validatePreferences({
      workType: preferred_work_type,
      location: preferred_location,
      salaryMin: expected_salary_min,
      salaryMax: expected_salary_max,
      employmentTypes: employment_types,
    });
    if (preferenceValidation.error) {
      return res.status(400).json({ message: preferenceValidation.error });
    }
    const {
      minimum: cleanSalaryMin,
      maximum: cleanSalaryMax,
      selectedEmploymentTypes,
    } = preferenceValidation;

    conn = await pool.getConnection();
    await conn.beginTransaction();

    await conn.query(
      `UPDATE user_profiles
       SET
         preferred_work_type = ?,
         preferred_location = ?,
         expected_salary_min = ?,
         expected_salary_max = ?
       WHERE user_id = ?`,
      [
        preferred_work_type,
        preferred_location,
        cleanSalaryMin,
        cleanSalaryMax,
        req.user.userId,
      ]
    );

    const [profiles] = await conn.query(
      'SELECT profile_id FROM user_profiles WHERE user_id = ?',
      [req.user.userId]
    );
    if (profiles.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: 'Profile not found.' });
    }

    await conn.query('DELETE FROM user_employment_preferences WHERE profile_id = ?', [profiles[0].profile_id]);
    if (selectedEmploymentTypes.length > 0) {
      await conn.query(
        'INSERT INTO user_employment_preferences (profile_id, employment_type) VALUES ?',
        [selectedEmploymentTypes.map((employmentType) => [profiles[0].profile_id, employmentType])]
      );
    }
    await conn.commit();

    return res.json({
      message: 'Profile updated.',
    });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    console.error('Update profile error:', err);

    return res.status(500).json({
      message: 'Server error updating profile.',
    });
  } finally {
    if (conn) conn.release();
  }
};

// ============================================
// GET /api/auth/me
// ============================================
exports.getMe = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT
         u.user_id,
         u.full_name,
         u.email,
         u.role,
         p.profile_id,
         p.preferred_work_type,
         p.preferred_location,
         p.expected_salary_min,
         p.expected_salary_max,
         p.profile_completion
       FROM users u
       LEFT JOIN user_profiles p
         ON p.user_id = u.user_id
       WHERE u.user_id = ?`,
      [req.user.userId]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        message: 'User not found.',
      });
    }

    const [employmentRows] = await pool.query(
      `SELECT employment_type
       FROM user_employment_preferences
       WHERE profile_id = ?
       ORDER BY FIELD(employment_type, 'Full-time', 'Part-time', 'Contract', 'Internship')`,
      [rows[0].profile_id]
    );

    return res.json({
      user: {
        ...rows[0],
        employment_types: employmentRows.map((row) => row.employment_type),
      },
    });
  } catch (err) {
    console.error('GetMe error:', err);

    return res.status(500).json({
      message: 'Server error.',
    });
  }
};

// ============================================
// PUT /api/auth/account
// Update name + email
// ============================================
exports.updateAccount = async (req, res) => {
  try {
    const { fullName } = req.body;
    const accountValidation = validateAccountFields({ fullName, email: req.body.email });
    if (accountValidation.error) {
      return res.status(400).json({ message: accountValidation.error });
    }
    const { fullName: cleanFullName, email } = accountValidation;

    const [dup] = await pool.query(
      `SELECT user_id
       FROM users
       WHERE LOWER(email) = ?
         AND user_id != ?
       LIMIT 1`,
      [email, req.user.userId]
    );

    if (dup.length > 0) {
      return res.status(409).json({
        message: 'That email is already in use.',
      });
    }

    await pool.query(
      `UPDATE users
       SET full_name = ?, email = ?
       WHERE user_id = ?`,
      [cleanFullName, email, req.user.userId]
    );

    return res.json({
      message: 'Account updated.',
      user: {
        fullName: cleanFullName,
        email,
      },
    });
  } catch (err) {
    console.error('Update account error:', err);

    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        message: 'That email is already in use.',
      });
    }

    return res.status(500).json({
      message: 'Error updating account.',
    });
  }
};
