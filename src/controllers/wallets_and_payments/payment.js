const Payment = require("../../models/payment");

const instance = require("./app");
const crypto = require("crypto");
const asyncErrorHandler = require("../../utils/asyncErrorHandler");
const { success, error } = require("../../utils/responseHandler");
const { validateRequiredFields } = require("../../utils/validationHelpers");

exports.checkout = asyncErrorHandler(async (req, res) => {
  const validationError = validateRequiredFields(req.body, ["amount"]);
  if (validationError) {
    return error(res, 400, validationError);
  }

  const options = {
    amount: Number(req.body.amount * 100),
    currency: "INR",
  };

  const order = await instance.orders.create(options);
  console.log(order);

  success(res, 200, "Order created successfully", { order });
});
exports.paymentVerification = asyncErrorHandler(async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } =
    req.body;

  const validationError = validateRequiredFields(req.body, [
    "razorpay_order_id",
    "razorpay_payment_id",
    "razorpay_signature",
  ]);
  if (validationError) {
    return error(res, 400, validationError);
  }

  const redirectUrl = "https://workleisure.in/payment_success";

  if (!process.env.RAZORPAY_TEST_KEY_SECRET) {
    return error(res, 500, "Razorpay API secret not configured");
  }

  const body = `${razorpay_order_id}|${razorpay_payment_id}`;

  const expectedSignature = crypto
    .createHmac("sha256", process.env.RAZORPAY_TEST_KEY_SECRET)
    .update(body.toString())
    .digest("hex");

  const isAuthentic = expectedSignature === razorpay_signature;

  if (isAuthentic) {
    // Db call
    const payment = await Payment.create({
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    });
    payment.save();

    return success(res, 200, "Payment verified successfully", {
      payment_id: razorpay_payment_id,
      redirectUrl: `${redirectUrl}/payment_success?reference=${razorpay_payment_id}`,
    });
  } else {
    return error(res, 400, "Invalid signature");
  }
});
exports.getKey = asyncErrorHandler(async (req, res) => {
  success(res, 200, "Razorpay key fetched successfully", {
    key: process.env.RAZORPAY_TEST_KEY_ID,
  });
});
