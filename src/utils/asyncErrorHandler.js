module.exports = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch((err) => {
    console.error('Async Error Handler caught an error:', err);
    next(err);
  });
};
