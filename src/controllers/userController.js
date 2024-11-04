const User = require("../models/User");


// get Logged In User  
exports.getUserDetails = async (req, res) => {
    try {
        const { user_id, role, restaurant_id } = req.user;
  
        const user = await User.findById(user_id).select('-password');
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
                    role: user.role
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
        } else {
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
    const userId = req.user._id;
    const { name, email, password, restaurant_name, address, opening_time, closing_time, status } = req.body;

    const updatedUser = await User.findByIdAndUpdate(
    userId,
    { name, email, password, restaurant_name, address, opening_time, closing_time, status },
    { new: true }
    );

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
}
};
  