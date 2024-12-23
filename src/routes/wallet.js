const express = require("express");
const { addWallet, getWalletDetails, updateWallet } = require("../controllers/wallets_and_payments/wallet");
const walletRouter = express.Router();

walletRouter.post('/wallet', addWallet);
walletRouter.get('/wallet/:id', getWalletDetails);
walletRouter.put('/wallet/:id', updateWallet);

module.exports = walletRouter;