const jwt = require('jsonwebtoken');
const User = require('../models/User');

const auth = async (req, res, next) => {
    // Extract token from Authorization header
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ msg: 'No token, authorization denied' });
    }

    try {
        // Verify token
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        
        const user = await User.findById(decoded.id).select('-password').populate('restaurantId', '_id.name');

        if (!user) {
            return res.status(401).json({ msg: 'Token is not valid' });
        }
        
        req.user = {
            _id: user._id,
            name: user.name,
            restaurantId: user.restaurantId?._id
        };
        req.restaurantId = user.restaurantId?._id;
        
        next();
    } catch (err) {
        console.error('Auth Middleware Error:', err);
        res.status(401).json({ msg: 'Token is not valid' });
    }
};

module.exports = auth;
