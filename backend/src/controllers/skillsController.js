const pool = require('../config/db');

// GET /api/skills — all available skills grouped by category
exports.getAllSkills = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM skills ORDER BY category, skill_name');
    res.json({ skills: rows });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching skills.' });
  }
};

// GET /api/skills/my — user's selected skills
exports.getMySkills = async (req, res) => {
  try {
    const userId = req.user.userId;
    const [profileRows] = await pool.query(
      'SELECT profile_id FROM user_profiles WHERE user_id = ?', [userId]
    );
    if (profileRows.length === 0) return res.json({ skills: [] });

    const [rows] = await pool.query(
      `SELECT us.skill_id, s.skill_name, s.category
       FROM user_skills us
       JOIN skills s ON s.skill_id = us.skill_id
       WHERE us.profile_id = ?
       ORDER BY s.category, s.skill_name`,
      [profileRows[0].profile_id]
    );
    res.json({ skills: rows });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching user skills.' });
  }
};

// POST /api/skills/my — save user's skills (array of skill_ids they have)
// Body: { skillIds: [1, 3, 5, ...] }
exports.saveMySkills = async (req, res) => {
  let conn;
  let transactionStarted = false;

  try {
    const userId = req.user.userId;
    const { skillIds } = req.body;

    if (!Array.isArray(skillIds)) {
      return res.status(400).json({ message: 'skillIds array is required.' });
    }

    const normalizedSkillIds = skillIds.map((id) => Number(id));
    if (normalizedSkillIds.some((id) => !Number.isInteger(id) || id <= 0)) {
      return res.status(400).json({
        message: 'One or more selected skills are invalid.',
      });
    }

    const uniqueSkillIds = [...new Set(normalizedSkillIds)];
    if (uniqueSkillIds.length === 0) {
      return res.status(400).json({
        message: 'Select at least one career skill and one language.',
      });
    }

    conn = await pool.getConnection();

    const [profileRows] = await conn.query(
      'SELECT profile_id FROM user_profiles WHERE user_id = ?', [userId]
    );
    if (profileRows.length === 0) {
      return res.status(404).json({ message: 'User profile not found.' });
    }
    const profileId = profileRows[0].profile_id;

    const [catalogueSkills] = await conn.query(
      `SELECT skill_id, category
       FROM skills
       WHERE skill_id IN (?)`,
      [uniqueSkillIds]
    );

    if (catalogueSkills.length !== uniqueSkillIds.length) {
      return res.status(400).json({
        message: 'One or more selected skills do not exist in the catalogue.',
      });
    }

    const hasCareerSkill = catalogueSkills.some(
      (skill) => skill.category !== 'Languages'
    );
    const hasLanguageSkill = catalogueSkills.some(
      (skill) => skill.category === 'Languages'
    );

    if (!hasCareerSkill || !hasLanguageSkill) {
      return res.status(400).json({
        message: 'Select at least one career skill and one language.',
      });
    }

    await conn.beginTransaction();
    transactionStarted = true;

    await conn.query('DELETE FROM user_skills WHERE profile_id = ?', [profileId]);

    const values = uniqueSkillIds.map((id) => [profileId, id]);
    await conn.query(
      'INSERT INTO user_skills (profile_id, skill_id) VALUES ?',
      [values]
    );

    await conn.commit();
    transactionStarted = false;

    res.json({ message: 'Skills saved.', count: uniqueSkillIds.length });
  } catch (err) {
    if (conn && transactionStarted) {
      await conn.rollback().catch(() => {});
    }
    console.error('Save skills error:', err);
    res.status(500).json({ message: 'Error saving skills.' });
  } finally {
    if (conn) conn.release();
  }
};
