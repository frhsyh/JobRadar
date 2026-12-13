const express = require('express');
const router = express.Router();
const jobsController = require('../controllers/jobsController');

router.get('/', jobsController.getJobs);
router.get('/sources', jobsController.getJobSources);
router.get('/:id', jobsController.getJobById);

module.exports = router;
