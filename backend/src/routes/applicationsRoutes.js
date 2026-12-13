const express = require('express');
const router = express.Router();
const applicationsController = require('../controllers/applicationsController');
const authMiddleware = require('../middleware/auth');

router.use(authMiddleware);

router.get('/recommended', applicationsController.getRecommendations);
router.get('/compare', applicationsController.getComparison);
router.get('/rbes/:jobId', applicationsController.getRBESAnalysis);

module.exports = router;
