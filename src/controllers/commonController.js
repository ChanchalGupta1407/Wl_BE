const Enquiry = require('../models/enquirySchema');

const addEnquiry = async (req, res) => {
  try {
    const { firstName, lastName, email, phoneNumber, message } = req.body;

    if (!firstName || !email || !phoneNumber || !message) {
      return res.status(400).json({
        success: false,
        message: 'firstName, email, phoneNumber and message are required',
      });
    }

    const newEnquiry = new Enquiry({
      firstName,
      lastName,
      email,
      phoneNumber,
      message,
    });

    const saved = await newEnquiry.save();

    return res.status(201).json({
      success: true,
      message: 'Enquiry created successfully',
      data: saved,
    });
  } catch (error) {
    console.error('Error in addEnquiry:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error.message,
    });
  }
};

module.exports = {
  addEnquiry,
};
