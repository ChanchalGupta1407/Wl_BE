const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Restaurant = require("../models/restaurant");
const Table = require("../models/tables");
const mongoose = require("mongoose");
const { sendEmail } = require("../helper/emailSend");
require("dotenv").config();

// Register Functions
exports.register = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  
  try {
    const { name, email, password, restaurant_name, address, contact_no, profile_img, role } = req.body;
    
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
      profile_img,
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
      const newRestaurant = await restaurant.save({ session });
      newUser.restaurant_id = newRestaurant._id;
      await newUser.save({ session });
      
      const defaultTable = new Table({
        table_no: "A1",
        occupancy: 2,
        available_seats: 2,
        isAvailable: true,
        restaurant: newRestaurant._id,
      });
      await defaultTable.save({session});
      newRestaurant.tables.push(defaultTable._id);
      await newRestaurant.save({ session });
    }
    await session.commitTransaction();
    session.endSession();
    
    // const token = jwt.sign(
    //   {
    //     userId: newUser._id,
    //     role: newUser.role,
    //     restaurant_id: newUser.restaurant_id,
    //   },
    //   process.env.JWT_SECRET,
    //   {
    //     expiresIn: "2h",
    //   }
    // );
    
    res.status(200).json({
      success: true,
      message: "User created successfully",
      // token,
      // user: newUser,
      body: {
        id: newUser._id,
        name: newUser.name,
        email: newUser.email,
        contact_no: newUser.contact_no,
        role: newUser.role,
        restaurant_id: newUser.restaurant_id,
        restaurant_name: restaurant_name,
        address: address,
        isNewUser: newUser.isNewUser,
        createdAt: newUser.createdAt,
        updatedAt: newUser.updatedAt
      }
    });
  } catch (err) {
    if (session.inTransaction()) {
      await session.abortTransaction();
      session.endSession();
    }
    
    console.error(err.message);
    res.status(500).json({
      success: false,
      message: "Error during Registraion",
      error: err.message,
    });
  }
};

// singin funciton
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
    
    if (await bcrypt.compare(password, user.password)) {
      const payload = {
        user_id: user._id,
        email: user.email,
        role: user.role,
        restaurant_id: user.restaurant_id,
      };

      if (!process.env.JWT_SECRET || !process.env.REFRESH_TOKEN_SECRET) {
        throw new Error('JWT_SECRET or REFRESH_TOKEN_SECRET is missing in environment variables');
      }
      
      const accessToken = jwt.sign(payload, process.env.JWT_SECRET, {
        expiresIn: "15m",
        algorithm: "HS256",
      });
      const refreshToken = jwt.sign(payload, process.env.REFRESH_TOKEN_SECRET, {
        expiresIn: "7d",
        algorithm: "HS256",
      });
      
      user.refreshToken = refreshToken;
      await user.save();
      
      res.cookie('accessToken',accessToken, {httpOnly: true, path: '/', sameSite: 'None', secure: true});
      res.cookie('refreshToken',refreshToken, {httpOnly: true, path: '/', sameSite: 'None', secure: true});
      
      res.status(200).json({
        success: true,
        message: "login successfull",
        // accessToken,
        // refreshToken,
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
          restaurant_id: user.restaurant_id,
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
      error: err.message,
    });
  }
};

//refresh-token function
exports.refresh_token = async (req, res) => {
  const  refreshToken  = req.cookies.refreshToken || req.body;

  if (!refreshToken)
    return res.status(401).json({ msg: "No refresh token provided." });

  try {
    const decoded = jwt.verify(refreshToken, process.env.REFRESH_TOKEN_SECRET);

    const user = await User.findById(decoded.user_id);
    if (!user || user.refreshToken !== refreshToken) {
      return res.status(403).json({ msg: "Invalid refresh token" });
    }

    const payload = {
      user_id: user._id,
      email: user.email,
      role: user.role,
      restaurant_id: user.restaurant_id,
    };

    const accessToken = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: "15m",
      algorithm: "HS256",
    });

    res.cookie('accessToken',accessToken, {httpOnly: true, path: '/', sameSite: 'None', secure: true});

    res.status(200).json({
      success: true,
      message: "Recived New Access token",
      accessToken: accessToken,
    });
  } catch (error) {
    console.error("Refresh Token Error:", error);
    res.status(403).json({
      success: false,
      message: "Invalid Refresh Token",
      error: error.message,
    });
  }
};

// logout function
exports.logout = async (req, res) => {
  try {
    const { user_id } = req.user;
    const user = await User.findById(user_id);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User not authenticated",
      });
    }
    user.refreshToken = null;
    await user.save();
    res.clearCookie('refreshToken', {
      httpOnly: true,
      secure: true
    });

    res.status(200).json({
      success: true,
      message: "User logged out",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
  })
  }
};

// forget password
exports.forgetPassword = async (req, res) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({
      success: false,
      message: "Please provide an email",
    });
  }

  try {
    let user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User not found. Please provide a valid email address.",
      });
    }

  const token = jwt.sign(
    { id: user._id }, 
    process.env.JWT_SECRET, 
    { expiresIn: '15m' } 
  );

  const resetLink = `http://localhost:5173/resetPassword?token=${token}`;
  await sendEmail(email, resetLink);

  return res.status(200).json({
    success: true,
    message: "Password reset link sent to your email.",
  });

  } catch (error) {
    console.error("Error in forgetPassword:", error);
    return res.status(500).json({
      success: false,
      message: "An error occurred. Please try again later.",
    });
  }
};

exports.verifyResetToken = (req, res) => {
  const { token } = req.body;

  if (!token) {
    return res.status(400).json({
      success: false,
      message: "Token is required.",
    });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    return res.status(200).json({
      success: true,
      message: "Token is valid.",
      userId: decoded.id, 
    });
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired token.",
    });
  }
};

