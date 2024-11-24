const Wallet = require("../models/wallet");


exports.addWallet =  async (req, res) => {
    try {
      const { userId, balance, threshold } = req.body;
  
      if (!userId || balance === undefined || threshold === undefined) {
        return res.status(400).json({
          success: false,
          msg: 'Missing required fields: userId, balance, or threshold.'
        });
      }
  
      // Create a new wallet
      const newWallet = new Wallet({
        userId,
        balance,
        redeemableBalance: balance, 
        threshold
      });
  
      await newWallet.save();
  
      res.status(201).json({
        success: true,
        msg: 'Wallet created successfully',
        data: {
            wallet_id: newWallet._id,
            user_id: newWallet.userId,
            balance: newWallet.balance,
            redeemable_balance: newWallet.redeemableBalance,
            threshold: newWallet.threshold,
            created_at: newWallet.createdAt
        }
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({
        success: false,
        msg: 'Failed to create wallet',
        error: error.message
      });
    }
  };
  

  exports.getWalletDetails = async (req, res) => {
    try {
      const { id } = req.params;
  
      const wallet = await Wallet.findOne({ walletId: id });
  
      if (!wallet) {
        return res.status(404).json({
          success: false,
          msg: 'Wallet not found'
        });
      }
  
      res.status(200).json({
        success: true,
        msg: 'Wallet fetched successfully',
        data: wallet
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({
        success: false,
        msg: 'Failed to fetch wallet',
        error: error.message
      });
    }
};

exports.updateWallet = async (req, res) => {
    try {
      const { id } = req.params;
      const { balance, redeemableBalance, threshold } = req.body;
  
      const wallet = await Wallet.findOneAndUpdate(
        { walletId: id },
        { balance, redeemableBalance, threshold },
        { new: true }
      );
  
      if (!wallet) {
        return res.status(404).json({
          success: false,
          msg: 'Wallet not found'
        });
      }
  
      res.status(200).json({
        success: true,
        msg: 'Wallet updated successfully',
        data: wallet
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({
        success: false,
        msg: 'Failed to update wallet',
        error: error.message
      });
    }
};
  
  