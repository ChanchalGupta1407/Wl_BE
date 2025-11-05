const express = require('express');
const router = express.Router();
const { createPurchaseTransaction, createCashoutRequest, completeCashout, rejectCashout } = require('../controllers/walletTransactionController');
const { auth, authorize } = require('../middlewares/auth');

router.post('/purchase', auth, createPurchaseTransaction);
router.post('/cashout-request', auth, createCashoutRequest);
router.post('/cashout-complete', auth, authorize(['admin']), completeCashout);
router.post('/cashout-reject', auth, authorize(['admin']), rejectCashout);

module.exports = router;
