const express = require('express');
const { register, login, refresh_token, logout } = require('../controllers/authController');
const auth = require('../middlewares/auth');
const router = express.Router();
router.post('/auth/register', register);
router.post('/auth/login', login);
router.post('/refresh_token', refresh_token);
router.post('/logout', auth, logout);
module.exports = router;
