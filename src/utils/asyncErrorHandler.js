module.exports = (fn) => (req, res, next) => {
  return Promise.resolve(fn(req, res, next)).catch((err) => {
    console.error('Async Error Handler caught an error:', err);
    if (next) {
      next(err);
    } else {
      throw err;
    }
  });
};
