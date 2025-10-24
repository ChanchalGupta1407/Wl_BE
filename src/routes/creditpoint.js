const express = require('express');
const router = express.Router();
const {
  addCreditPoint,
  getUserCreditPoints,
  redeemPoints,
} = require('../controllers/creditpoint');
const { isAdmin } = require('../middlewares/adminAuth');

router.post('/add-credit', isAdmin, addCreditPoint);
router.get('/creditpoints/:userId', getUserCreditPoints);
router.post('/redeem', redeemPoints);

module.exports = router;
