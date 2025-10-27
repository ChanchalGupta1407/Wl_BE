const express = require('express');
const {
  register,
  login,
  forgetPassword,
  verifyResetToken,
  verifyEmail,
} = require('../controllers/auth');
const {
  getEntity,
  getEntityById,
} = require('../controllers/entity');
const { sendOtp, verifyOtp } = require('../controllers/otpController');
const { verifyIdTokenAndLogin } = require('./firebaseAuth');
const { getRecommendedEntity, searchEntity } = require('../controllers/Recommendation');
const { getAvailablePlans } = require('../controllers/subscriptionController');
const { getMasterData } = require('../controllers/masterData');
const { respondToInvitation } = require('../controllers/organisation');
const { addEnquiry } = require('../controllers/commonController');
const router = express.Router();

router.post('/register', register);
router.post('/login', login);
router.post('/forget_password', forgetPassword);
router.post('/verify_token', verifyResetToken);
router.get('/verify-email/:token', verifyEmail);
router.post('/send-otp', sendOtp);
router.post('/verify-otp', verifyOtp);
router.post('/verify_user_and_login', verifyIdTokenAndLogin);
router
  .route('/entities')
  .post(getEntity) // POST is used for Flutter app compatibility to fetch entities
  // .get(getEntity);
router.get('/entities/recommended', getRecommendedEntity);
router.get('/entities/:entityId', getEntityById);
router.get('/entities/search', searchEntity);
router.get('/plans', getAvailablePlans);
router.get('/masterdata', getMasterData);
router.post('/employees/invitations/:token/respond', respondToInvitation);
router.post('/add-enquiry', addEnquiry);
module.exports = router;
