const express = require('express');
const router = express.Router();
const skillsController = require('../controllers/skillsController');
const authMiddleware = require('../middleware/auth');

router.get('/', skillsController.getAllSkills);
router.get('/my', authMiddleware, skillsController.getMySkills);
router.post('/my', authMiddleware, skillsController.saveMySkills);

module.exports = router;
