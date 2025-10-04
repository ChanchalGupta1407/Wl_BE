const BankDetails = require("../../models/bank-details"); // Path to your BankDetails schema
const asyncErrorHandler = require("../../../utils/asyncErrorHandler");
const { success, error } = require("../../../utils/responseHandler");
const {
  validateRequiredFields,
  isValidObjectId,
} = require("../../../utils/validationHelpers");

exports.addBankDetails = asyncErrorHandler(async (req, res) => {
  const {
    userId,
    accountNumber,
    accountHolderName,
    ifscCode,
    bankName,
    branchName,
    isDefault,
  } = req.body;

  const validationError = validateRequiredFields(req.body, [
    "userId",
    "accountNumber",
    "accountHolderName",
    "ifscCode",
    "bankName",
    "branchName",
  ]);
  if (validationError) {
    return error(res, 400, validationError);
  }

  if (!isValidObjectId(userId)) {
    return error(res, 400, "Invalid User ID.");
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
    isVerified: false,
  });

  await newBankDetails.save();

  success(res, 201, "Bank details added successfully", {
    data: newBankDetails,
  });
});

exports.updateBankDetails = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const {
    accountNumber,
    accountHolderName,
    ifscCode,
    bankName,
    branchName,
    isDefault,
  } = req.body;

  if (!isValidObjectId(id)) {
    return error(res, 400, "Invalid Bank Details ID.");
  }

  const bankDetails = await BankDetails.findById(id);

  if (!bankDetails) {
    return error(res, 404, "Bank details not found");
  }

  if (accountNumber) bankDetails.accountNumber = accountNumber;
  if (accountHolderName) bankDetails.accountHolderName = accountHolderName;
  if (ifscCode) bankDetails.ifscCode = ifscCode;
  if (bankName) bankDetails.bankName = bankName;
  if (branchName) bankDetails.branchName = branchName;

  if (isDefault) {
    await BankDetails.updateMany(
      { userId: bankDetails.userId },
      { isDefault: false },
    );
    bankDetails.isDefault = true;
  }

  await bankDetails.save();

  success(res, 200, "Bank details updated successfully", { data: bankDetails });
});
exports.getBankDetails = asyncErrorHandler(async (req, res) => {
  const bankDetails_id = req.params;

  if (!isValidObjectId(bankDetails_id.id)) {
    return error(res, 400, "Invalid Bank Details ID.");
  }

  const bankDetails = await BankDetails.findOne({
    _id: bankDetails_id.id,
    isDeleted: true,
  });

  if (!bankDetails) {
    return error(res, 404, "Bank Details are not found or has been deleted.");
  }

  success(res, 200, "Bank Details fetched successfully", { data: bankDetails });
});
exports.deleteBankDetails = asyncErrorHandler(async (req, res) => {
  const bankDetails_id = req.params;

  if (!isValidObjectId(bankDetails_id.id)) {
    return error(res, 400, "Invalid Bank Details ID.");
  }

  const bankDetails = await BankDetails.findByIdAndUpdate(
    bankDetails_id.id,
    { $set: { isDeleted: true } },
    { new: true },
  );

  if (!bankDetails) {
    return error(res, 404, "Can not find Bank details");
  }

  success(res, 200, "Deleted bank details of a User", { data: [] });
});
