// controllers/authController.js
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Restaurant = require("../models/restaurant");
require("dotenv").config();

exports.register = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const {
      name,
      email,
      password,
      restaurant_name,
      address,
      contact_no,
      role,
    } = req.body;
    // console.log('Request data:', req.body);
    if (!name || !email || !password || !contact_no) {
      return res.status(400).json({
        success: false,
        message: "Name, email, password, and contact number are required.",
      });
    }

    let user = await User.findOne({ email });
    if (user) {
      return res.status(400).json({
        success: false,
        message: "User already exists",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const userRole = role || "restaurant_manager";

    user = new User({
      name,
      email,
      password: hashedPassword,
      contact_no,
      role: userRole,
    });

    const newUser = await user.save({ session });

    if (userRole === "restaurant_manager") {
      if (!restaurant_name || !address) {
        await session.abortTransaction();
        session.endSession();
        return res.status(400).json({
          success: false,
          message:
            "Restaurant Name, address are required for restaurant owners.",
        });
      }

      const restaurant = new Restaurant({
        name: restaurant_name,
        address,
        email: email,
        contact_no: contact_no,
        status: "Closed",
        owner: newUser._id,
      });
      // console.log('Restaurant object:', restaurant);
      
      const newRestaurant = await restaurant.save({ session });
    //   console.log('New Restaurant Created:', newRestaurant);

      newUser.restaurant_id = newRestaurant._id;
      await newUser.save({ session });
    }
    await session.commitTransaction();
    session.endSession();

    const token = jwt.sign(
      { userId: newUser._id, role: newUser.role, restaurant_id: newUser.restaurant_id },
      process.env.JWT_SECRET,
      {
        expiresIn: "2h",
      }
    );

    res.status(200).json({
      success: true,
      message: "User created successfully",
      token,
      user: newUser,
    });
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    console.error(err.message);
    res.status(500).json({
      success: false,
      message: "Error during Registraion",
      error: err.message,
    });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Please provide email and password",
      });
    }

    let user = await User.findOne({ email });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User not found",
      });
    }
    // console.log('Restaurant ID in User:', user.restaurant_id);
    if (await bcrypt.compare(password, user.password)) {
      const payload = {
        user_id: user._id,
        email: user.email,
        role: user.role,
        restaurant_id: user.restaurant_id,
      };
    //   console.log('Restaurant ID in payload:', payload.restaurant_id);
      const token = jwt.sign(payload, process.env.JWT_SECRET, {
        expiresIn: "2h",
        algorithm: "HS256",
      });
    //   user = user.toObject();
    //   user.token = token;
    //   user.password = undefined;

      res.status(200).json({
        success: true,
        message: "login successfull",
        token,
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          restaurant_name: user.restaurant_name,
          address: user.address,
          opening_time: user.opening_time,
          closing_time: user.closing_time,
          status: user.status,
          role: user.role,
          isNewUser: user.isNewUser,
          restaurantId: user.restaurant_id,
        },
      });
    } else {
      res.status(401).json({
        success: false,
        message: "Incorrect password",
      });
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message
    });
  }
};

exports.userdetails = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ msg: "User not authenticated" });
    }

    const user = await User.findById(req.user._id).select("-password");
    console.log(user);
    if (!user) {
      return res.status(404).json({ msg: "User not found" });
    }

    res.json(user);
  } catch (err) {
    console.error("Error fetching user details:", err);
    res.status(500).send("Server Error");
  }
};

exports.updateUserDetails = async (req, res) => {
  try {
    const userId = req.user._id;

    const {
      name,
      email,
      password,
      restaurant_name,
      address,
      opening_time,
      closing_time,
      status,
    } = req.body;

    const updatedUser = await User.findByIdAndUpdate(
      userId,
      {
        name,
        email,
        password,
        restaurant_name,
        address,
        opening_time,
        closing_time,
        status,
      },
      { new: true }
    );

    res.status(200).json({
      success: true,
      message: "Userdetails updated successfully",
      data: updatedUser,
    });
  } catch (err) {
    console.error(err);
    res.status(500).send("Server Error");
  }
};

exports.getAllRestaurants = async (req, res) => {
  try {
    const restaurants = await User.find({ role: "restaurant_manager" });
    res.status(200).json(restaurants);
  } catch (err) {
    console.error("Error fetching restaurants:", err.message);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

exports.getUserDetails = async (req, res) => {
    try {
        const { user_id, role, restaurant_id } = req.user;
        console.log('Decoded Restaurant ID:', restaurant_id);
        console.log('Decoded User ID:', user_id);
        console.log('Decoded Role:', role);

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

        return res.status(200).json(response);
    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: 'Server error.',
            error: error.message
        })
    }
}