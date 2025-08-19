const express = require('express');
const { register, login, refresh_token, logout, forgetPassword, verifyResetToken, verifyEmail,} = require('../controllers/auth');
const {sendOtp, verifyOtp} = require('../controllers/otpController');
const { verifyIdTokenAndLogin } = require('./firebaseAuth');
const auth = require('../middlewares/auth')

const router = express.Router();


router.post('/register', register);
router.post('/login', login);
router.get('/refresh_token', refresh_token);
router.post('/logout',auth, logout);
router.post('/forget_password', forgetPassword);
router.post('/verify_token', verifyResetToken);
router.post('/verify_user_and_login', verifyIdTokenAndLogin);
router.get("/verify-email/:token", verifyEmail);
router.post("/send-otp", sendOtp);
router.post("/verify-otp", verifyOtp);


module.exports = router;
