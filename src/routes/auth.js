const express = require('express');
const { register, login, refresh_token, logout, forgetPassword, verifyResetToken, verifyEmail, updateOrganisationProfile} = require('../controllers/auth');
const {sendOtp, verifyOtp} = require('../controllers/otpController');
const auth = require('../middlewares/auth');
const { verifyIdTokenAndLogin } = require('./firebaseAuth');

const router = express.Router();

router.post('/auth/register', register);
router.post('/auth/login', login);
router.get('/refresh_token', refresh_token);
router.post('/logout', auth, logout);
router.post('/forget_password', forgetPassword);
router.post('/verify_token', verifyResetToken);
router.post('/verify_user_and_login', verifyIdTokenAndLogin);
router.get("/verify-email/:token", verifyEmail);
router.put("/organisation/profile", auth, updateOrganisationProfile);
router.post("/send-otp", sendOtp);
router.post("/verify-otp", verifyOtp);


module.exports = router;
