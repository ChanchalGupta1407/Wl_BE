const express = require('express');
const { logout, refresh_token , changePassword } = require('../controllers/auth');
const router = express.Router();
router.post('/logout', logout);
router.get('/refresh_token', refresh_token);
router.post('/change_password', changePassword);

module.exports = router;
