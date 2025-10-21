const Enquiry = require('../models/enquirySchema');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');

const addEnquiry = asyncErrorHandler(async (req, res) => {
  const { firstName, lastName, email, phoneNumber, message } = req.body;

  if (!firstName || !email || !phoneNumber || !message) {
    return error(res, 400, 'firstName, email, phoneNumber and message are required');
  }

  const newEnquiry = new Enquiry({
    firstName,
    lastName,
    email,
    phoneNumber,
    message,
  });

  const saved = await newEnquiry.save();

  return success(res, 201, 'Enquiry created successfully', { enquiry: saved });
});

module.exports = {
  addEnquiry,
};
