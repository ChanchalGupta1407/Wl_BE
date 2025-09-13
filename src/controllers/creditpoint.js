const CreditPoint = require("../models/creditpoint");

exports.addCreditPoint = async (req, res) => {
  try {
    const { userId, amount } = req.body;

    if (!userId || !amount) {
      return res.status(400).json({ success: false, msg: "userId and amount are required" });
    }

    // Conversion logic
    const points = amount; 

    const newCredit = new CreditPoint({
      userId,
      amount,
      points
    });

    await newCredit.save();

    res.status(201).json({
      success: true,
      message: "Credit points added successfully",
      data: newCredit
    });

  } catch (error) {
    res.status(500).json({ success: false, msg: error.message });
  }
};