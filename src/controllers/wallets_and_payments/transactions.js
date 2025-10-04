const Transaction = require("../../models/transaction");
const User = require("../../models/user");
const asyncErrorHandler = require("../../../utils/asyncErrorHandler");
const { success, error } = require("../../../utils/responseHandler");
const {
  validateRequiredFields,
  isValidObjectId,
} = require("../../../utils/validationHelpers");

exports.addtransactions = asyncErrorHandler(async (req, res) => {
  const {
    referral_partner_id,
    amount,
    transactionType,
    description,
    status,
    reference_id,
  } = req.body;

  const validationError = validateRequiredFields(req.body, [
    "referral_partner_id",
    "amount",
    "transactionType",
    "description",
  ]);
  if (validationError) {
    return error(res, 400, validationError);
  }

  if (!isValidObjectId(referral_partner_id)) {
    return error(res, 400, "Invalid Referral Partner ID.");
  }

  const transaction = await Transaction.create({
    referral_partner_id: referral_partner_id,
    amount,
    transactionType,
    description,
    status: status || "pending",
    reference_id,
  });

  await transaction.save();

  success(res, 201, "Transaction added successfully.", {
    transaction: transaction._id,
    user_id: referral_partner_id,
    type: transactionType,
    description: description,
    status: status,
    reference_id: reference_id,
  });
});
exports.totalTransactions = asyncErrorHandler(async (req, res) => {
  const { page, limit } = req.query;
  const skip = (page - 1) * limit;

  const transactions = await Transaction.find();
  const totalTransactions = await Transaction.countDocuments();

  success(res, 200, "Fetched all transactions", {
    data: transactions,
    totalDocuments: totalTransactions,
    totalPages: Math.ceil(totalTransactions / limit),
    currentPage: page,
    transactionsPerPage: limit,
  });
});
exports.transactionHistory = asyncErrorHandler(async (req, res) => {
  const { referral_partner_id } = req.body;

  if (!isValidObjectId(referral_partner_id)) {
    return error(res, 400, "Invalid Referral Partner ID.");
  }

  const transactions = await Transaction.find({ referral_partner_id });

  success(res, 200, "Fetched transaction history of Referral partner", {
    data: transactions,
  });
});
