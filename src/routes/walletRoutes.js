const express = require('express');
const router = express.Router();
const {
  createPurchaseTransaction,
  createCashoutRequest,
  completeCashout,
  manualSettleCashout,
  rejectCashout,
  getWalletDetails,
  getPaymentMethods,
  addPaymentMethod,
  deletePaymentMethod,
  getWalletTransactions,
  getEntityWalletTransactions,
  addMoneyToWallet,
  getAllCashoutRequests,
  createSendMoneyOrder,
  verifySendMoneyPayment,
} = require('../controllers/walletController');
const { authorize } = require('../middlewares/auth');

router.get('/details', getWalletDetails);
router.post('/purchase', createPurchaseTransaction);
router.post('/send-to-entity', createPurchaseTransaction); // legacy
router.post('/send-money/create-order', createSendMoneyOrder);
router.post('/send-money/verify', verifySendMoneyPayment);
router.post('/cashout-request', authorize(['entity_manager']), createCashoutRequest);
router.post('/cashout-complete', authorize(['admin']), completeCashout);
router.post('/cashout-manual-settle', authorize(['admin']), manualSettleCashout);
router.post('/cashout-reject', authorize(['admin']), rejectCashout);
router.get('/admin/cashout-requests', authorize(['admin']), getAllCashoutRequests);

router.get('/payment-methods', getPaymentMethods);
router.post('/payment-methods', addPaymentMethod);
router.delete('/payment-methods/:id', deletePaymentMethod);

router.get('/transactions', getWalletTransactions);
router.get('/entity/transactions', authorize(['entity_manager']), getEntityWalletTransactions);

router.post('/add-money', addMoneyToWallet);

module.exports = router;
