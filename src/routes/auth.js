const express = require("express");
const { logout, refresh_token } = require("../controllers/auth");
const router = express.Router();
router.post("/logout", logout);
router.get("/refresh_token", refresh_token);

module.exports = router;
