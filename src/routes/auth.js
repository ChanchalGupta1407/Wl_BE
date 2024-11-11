const express = require('express');
const { register, login, refresh_token } = require('../controllers/authController');
const router = express.Router();
router.post('/auth/register', register);
router.post('/auth/login', login);
router.post('/refresh_token', refresh_token);
module.exports = router;
