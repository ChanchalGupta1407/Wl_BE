const express = require('express');
const router = express.Router();
const { addCreditPoint, getUserCreditPoints, redeemPoints } = require('../controllers/creditpoint');

router.post('/add-credit', addCreditPoint);
router.get('/creditpoints/:userId', getUserCreditPoints);
router.post('/redeem', redeemPoints);

module.exports = router;
