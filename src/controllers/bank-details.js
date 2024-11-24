const BankDetails = require('../models/bank-details'); // Path to your BankDetails schema

exports.addBankDetails =  async (req, res) => {
  try {
    const {
      userId,
      accountNumber,
      accountHolderName,
      ifscCode,
      bankName,
      branchName,
      isDefault
    } = req.body;

    if (
      !userId ||
      !accountNumber ||
      !accountHolderName ||
      !ifscCode ||
      !bankName ||
      !branchName
    ) {
      return res.status(400).json({
        success: false,
        msg: 'Missing required fields'
      });
    }

    if (isDefault) {
      await BankDetails.updateMany({ userId }, { isDefault: false });
    }

    const newBankDetails = new BankDetails({
      userId,
      accountNumber,
      accountHolderName,
      ifscCode,
      bankName,
      branchName,
      isDefault,
      isVerified: false 
    });

    await newBankDetails.save();

    res.status(201).json({
      success: true,
      msg: 'Bank details added successfully',
      data: newBankDetails
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      msg: 'Failed to add bank details',
      error: error.message
    });
  }
};


exports.updateBankDetails = async (req, res) => {
    try {
      const { id } = req.params;
      const {
        accountNumber,
        accountHolderName,
        ifscCode,
        bankName,
        branchName,
        isDefault
      } = req.body;
  
      const bankDetails = await BankDetails.findById(id);
  
      if (!bankDetails) {
        return res.status(404).json({
          success: false,
          msg: 'Bank details not found'
        });
      }
  
      if (accountNumber) bankDetails.accountNumber = accountNumber;
      if (accountHolderName) bankDetails.accountHolderName = accountHolderName;
      if (ifscCode) bankDetails.ifscCode = ifscCode;
      if (bankName) bankDetails.bankName = bankName;
      if (branchName) bankDetails.branchName = branchName;
  
      if (isDefault) {
        await BankDetails.updateMany({ userId: bankDetails.userId }, { isDefault: false });
        bankDetails.isDefault = true;
      }
  
      await bankDetails.save();
  
      res.status(200).json({
        success: true,
        msg: 'Bank details updated successfully',
        data: bankDetails
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({
        success: false,
        msg: 'Failed to update bank details',
        error: error.message
      });
    }
};
  
