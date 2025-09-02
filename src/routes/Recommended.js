const express = require('express');
const router = express.Router();
const {
    getRecommendedEntity,
    searchEntity
} = require('../controllers/Recommendation');
router.get('/recommendedEntity', getRecommendedEntity);
router.get('/search-spaces', searchEntity);

module.exports = router;