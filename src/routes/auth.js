const express = require('express');
const { register, login, userdetails, updateUserDetails ,getAllRestaurants, getUserDetails } = require('../controllers/authController');
const auth = require('../middlewares/auth');

const router = express.Router();


router.post('/auth/register', register);
router.post('/auth/login', login);
router.get('/user/details', auth, getUserDetails);
// router.get("/user", auth, userdetails)
// router.put("/user", auth, updateUserDetails)

// router.get("/restroDetails",  getAllRestaurants)

module.exports = router;
