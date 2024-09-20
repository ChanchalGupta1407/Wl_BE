const express = require('express');
const { register, login, userdetails, updateUserDetails ,getAllRestaurants } = require('../controllers/authController');
const auth = require('../middlewares/auth');

const router = express.Router();


router.post('/register', register);
router.post('/login', login);

// router.get("/user", auth, userdetails)
// router.put("/user", auth, updateUserDetails)

// router.get("/restroDetails",  getAllRestaurants)

module.exports = router;
