const User = require("../models/User");
const Restaurant = require("../models/restaurant");
const bcrypt = require('bcryptjs')

// get Logged In User  
exports.getUserDetails = async (req, res) => {
    try {
        const { user_id, role, restaurant_id } = req.user;

        let userQuery = await User.findById(user_id).select('-password');

        if (role === "referral_partner") {
            userQuery = userQuery.populate('subscription');
        }

        const user = await userQuery;

        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found.' });
        }
        let response = {};
        if(role === 'admin'){
            response = {
                success: true,
                user: {
                    user_id: user._id,
                    name: user.name,
                    email: user.email,
                    role: user.role,
                    profile_img: user.profile_img
                }
            }
        } else if (role === 'restaurant_manager'){
            const restaurant = await Restaurant.findById(restaurant_id);
            if(!restaurant){
                return res.status(404).json({
                    success: false,
                    message: 'Restaurant not found.'
                });
            }
            response = {
                success: true,
                user: {
                    user_id: user._id,
                    name: user.name,
                    email: user.email,
                    role: user.role,
                    restaurant: {
                        restaurant_id: restaurant._id,
                        restaurant_name: restaurant.name,
                        address: restaurant.address,
                        opening_time: restaurant.opening_time,
                        closing_time: restaurant.closing_time,
                        status: restaurant.status
                    }
  
                }
            }
        } else if (role === "referral_partner"){
            response = {
                success: true,
                user: {
                    user_id: user._id,
                    name: user.name,
                    email: user.email,
                    role: user.role,
                    contact_no: user.contact_no,
                    subscription: user.subscription,
                }
            }
        }else {
            return res.status(403).json({ success: false, message: 'Access denied for this role.' });
        }
        return res.status(200).json({
          success: true,
          msg: `Fetched logged in User Details `,
          data: response
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Server error.',
            error: error.message
        })
    }
}
  

// update Function
exports.updateUserDetails = async (req, res) => {
try {
    const userId = req.body.userId || req.user.user_id;
    if (!userId) {
        return res.status(400).json({ success: false, message: "User ID is missing" });
    }

    const { name, email, password, contact_no, profile_img, role, referral_code, isNewUser } = req.body;
    const updateData = { name, email, contact_no, profile_img, role, referral_code, isNewUser };

    if (password) {
        const saltRounds =  10;
        updateData.password = await bcrypt.hash(password, saltRounds);
    }

    const updatedUser = await User.findByIdAndUpdate(
    userId,     
    { $set: updateData },
    { new: true, select: -password }
    ).lean();

    if (!updatedUser) {
        return res.status(404).json({ success: false, message: "User not found" });
    }

    res.status(200).json({
    success: true,
    message: "Userdetails updated successfully",
    data: updatedUser,
    });
} catch (err) {
    res.status(500).json({
    success: false,
    message: "Sever Error",
    error: err.message
    });
}};


// get users
exports.getUsers = async (req, res) => {
    try {
        const { page = 1, limit = 10 } = req.query;

        const query = {
            role: { $ne: 'admin' }
        };

        const skip = (page - 1) * limit;
 
        const users = await User.find(query)
        .populate('restaurant_id', 'name address contact_no owner')
        .skip(skip)
        .limit(limit)
        .exec();

        const totalUsers = await User.countDocuments(query);
        const response = users.map(user => ({
            id: user._id,
            name: user.restaurant_id?.name || '',
            location: user.restaurant_id?.address || '',
            owner_name: user.name,
            contact_no: user.contact_no || '',
            role: user.role,
            referredBy: user.role === 'admin' ? user.referredBy?._id : null, // Include referredBy for admins
            referredByDetails:
                user.role === 'admin' && user.referredBy
                    ? { name: user.referredBy.name, email: user.referredBy.email }
                    : null, 
            submission_date: user.createdAt,
        }))
        res.status(200).json({
            success: true,
            message: "Successfull Request",
            currentPage: page,
            totalPages: Math.ceil(totalUsers / limit),
            totalUsers,
            data: response
        });
    } catch (error) {
        console.error('Error Fetching Users', error);
        res.status(500).json({
            status: false,
            message: 'Server error',
            error: error.message
        });
    }
}
