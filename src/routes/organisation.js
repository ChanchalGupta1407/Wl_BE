const express = require("express");
const {
  updateOrganisationProfile,
  getPendingOrganisations,
  verifyOrganisation,
} = require("../controllers/organisation");
const router = express.Router();

router.put("/organisation/profile", updateOrganisationProfile);
router.get("/pending/organisations", getPendingOrganisations);
router.put("/verify-organisation/:organisationId", verifyOrganisation);

module.exports = router;
