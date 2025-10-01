const { error } = require('../utils/responseHandler');

/**
 * Middleware to check if a user has admin privileges.
 * This should be used AFTER the standard 'auth' middleware.
 */
const isAdmin = (req, res, next) => {
    if (req.user && req.user.role === 'admin') {
        return next();
    }
    return error(res, 403, 'Access denied. Admin privileges required.');
};

module.exports = { isAdmin };
