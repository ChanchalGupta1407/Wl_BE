exports.success = (res, statusCode, message, data = {}) => {
  res.status(statusCode).json({ success: true, message, ...data });
};

exports.error = (res, statusCode, message, errorDetails = null) => {
  res.status(statusCode).json({ success: false, message, error: errorDetails || message });
};
