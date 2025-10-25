const express = require('express');
const router = express.Router();
const {
  logout,
  refresh_token,
  changePassword,
} = require('../controllers/auth');

router.post('/logout', logout);
router.get('/refresh_token', refresh_token);
router.post('/change_password', changePassword);

module.exports = router;
