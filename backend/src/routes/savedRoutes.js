const express = require('express');
const router = express.Router();
const savedController = require('../controllers/savedController');
const authMiddleware = require('../middleware/auth');

router.use(authMiddleware);

router.get('/', savedController.getSaved);
router.post('/:jobId', savedController.saveJob);
router.delete('/:jobId', savedController.unsaveJob);
router.get('/:jobId/check', savedController.checkSaved);
router.patch('/:jobId/applied', savedController.toggleApplied);

module.exports = router;