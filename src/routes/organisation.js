const express = require('express');
const {updateOrganisationProfile} = require('../controllers/organisation')
const router = express.Router();

router.put("/organisation/profile", updateOrganisationProfile);


module.exports = router;