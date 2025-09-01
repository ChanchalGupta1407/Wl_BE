require("dotenv").config();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/user");
const Entity = require("../models/entity");
const Organisation = require("../models/organisation")
const Table = require("../models/tables");
const mongoose = require("mongoose");
// const asyncErrorHandler = require("../utils/asyncErrorHandler")
const { sendEmail, sendEmailForVerification } = require("../helper/emailSend");


const findUserOrganisation = async (userId) => {
  return await Organisation.findOne({
    $or: [
      { owner: userId },
      { employees: userId }
    ]
  });
};


const sendVerification = async (email, token) => {
  try {
    const verificationLink = `https://workleisure.in/verify-email/${token}`;
    await sendEmailForVerification(email, verificationLink);
  } catch (err) {
    console.error("Error sending verification email:", err);
  }
};


exports.register = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    let { 
      name, 
      email, 
      password, 
      contact_no, 
      profile_img, 
      role: userRole,
      entity_name,
      address,
      companyName,
      location 
    } = req.body;

    if ((!name || name.trim() === "") && userRole === "organisation" && companyName) {
      name = companyName; 
    }
    
    if (!name || !email || !password || !contact_no) {
      return res.status(400).json({
        success: false,
        message: "Name, email, password, and contact number are required.",
      });
    }

    email = email.toLowerCase();

    let user = await User.findOne({ email });
    if (user) {
      return res.status(400).json({ success: false, message: "User already exists" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    user = new User({
      name,
      email,
      password: hashedPassword,
      contact_no,
      profile_img,
      role: userRole,
      isVerified: userRole === "professional" ? true : false,
    });

    const newUser = await user.save({ session });

   if (userRole === "entity_manager") {
  if (!entity_name || !address) {
    await session.abortTransaction();
    session.endSession();
    return res.status(400).json({ success: false, message: "Entity Name and Address are required." });
  }

  // Debug: Log the incoming location data
  console.log("Location data received:", location);

  const entityData = {
    name: entity_name,
    address,
    email: email,
    contact_no: contact_no,
    status: "Closed",
    owner: newUser._id,
  };

  // Handle location coordinates properly
  if (location && location.lat !== undefined && location.lng !== undefined) {
    entityData.location = {
      type: "Point",
      coordinates: [parseFloat(location.lng), parseFloat(location.lat)] // Ensure numbers
    };
    console.log("Location set from frontend:", entityData.location);
  } else {
    // Fallback location (Jaipur coordinates)
    entityData.location = {
      type: "Point",
      coordinates: [75.7873, 26.9124]
    };
    console.log("Using fallback location:", entityData.location);
  }

  // Debug: Log the complete entity data before saving
  console.log("Entity data before save:", entityData);

  const entity = new Entity(entityData);
  
  try {
    const newEntity = await entity.save({ session });
    console.log("Entity saved successfully:", newEntity.location);
    
    newUser.entity_id = newEntity._id;
    await newUser.save({ session });

    const defaultTable = new Table({
      table_no: "A1",
      occupancy: 2,
      available_seats: 2,
      isAvailable: true,
      entity: newEntity._id,
    });

    await defaultTable.save({ session });
    newEntity.tables.push(defaultTable._id);
    await newEntity.save({ session });

    const token = jwt.sign(
      { user_id: newUser._id },
      process.env.JWT_SECRET,
      { expiresIn: "2h" }
    );
    await sendVerification(email, token);
  } catch (entityError) {
    console.error("Entity save error:", entityError);
    throw entityError; // Re-throw to be caught by outer catch block
  }
}

    if (userRole === "organisation") {
      if (!companyName) {
        await session.abortTransaction();
        session.endSession();
        return res.status(400).json({ success: false, message: "Organisation Name is required." });
      }

      const organisation = new Organisation({
        companyName,
        email: email,
        contact_no: contact_no,
        status: "Pending",
        owner: newUser._id
      });

      const newOrg = await organisation.save({ session });
      const orgToken = jwt.sign(
        { 
          user_id: newUser._id,
          organisation_id: newOrg._id   
        },
        process.env.JWT_SECRET,
        { expiresIn: "2h" }
      );
      await sendVerification(email, orgToken); 
    }
    
    await session.commitTransaction();
    session.endSession();
    
    let organisationData = null;
    if (userRole === "organisation") {
      organisationData = await findUserOrganisation(newUser._id);
    }

    const response = {
      success: true,
      message: userRole === "professional" 
        ? "User created successfully. You can now log in."
        : "User created successfully. Please check your email for verification.",
      body: {
        id: newUser._id,
        name: newUser.name,
        email: newUser.email,
        contact_no: newUser.contact_no,
        role: newUser.role,
        isNewUser: newUser.isNewUser,
        createdAt: newUser.createdAt,
        updatedAt: newUser.updatedAt
      }
    };
    if (newUser.entity_id) response.body.entity_id = newUser.entity_id;
    if (organisationData) response.body.organisation_id = organisationData._id;

    res.status(200).json(response);
  } catch (err) {
    if (session.inTransaction()) {
      await session.abortTransaction();
      session.endSession();
    }
    console.error(err.message);
    res.status(500).json({
      success: false,
      message: "Error during Registration",
      error: err.message,
    });
  }
};
exports.login = async (req, res) => {
  try {
    let { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Please provide email and password",
      });
    }

    email = email.toLowerCase();

    let user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User not found",
      });
    }

    if (user.isVerified === false) {
      return res.status(401).json({
        success: false,
        message: "User is not verified. Please verify your email.",
      });
    }
    
    if (user.status === "Block") {
      return res.status(401).json({
        success: false,
        message: "User is blocked. Please contact support.",
      });
    }

    if (await bcrypt.compare(password, user.password)) {
      const userOrganisation = await findUserOrganisation(user._id);
      const payload = {
        user_id: user._id,
        email: user.email,
        role: user.role,
        entity_id: user.entity_id,
        organisation_id: userOrganisation ? userOrganisation._id : null,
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
      let responseData = {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        isNewUser: user.isNewUser,
      };

      if (user.role === "entity_manager" && user.entity_id) {
        responseData = {
          ...responseData,
          entity_name: user.entity_name,
          address: user.address,
          opening_time: user.opening_time,
          closing_time: user.closing_time,
          status: user.status,
          entity_id: user.entity_id,
        };
      }

      if (user.role === "organisation" && userOrganisation) {
        responseData = {
          ...responseData,
          organisation_id: userOrganisation._id,
          companyName: userOrganisation.companyName,
          companyType: userOrganisation.companyType,
          gstNumber: userOrganisation.gstNumber,
          companyWebsite: userOrganisation.website, 
          companylinkedin: userOrganisation.linkedin, 
          instagram: userOrganisation.instagram,
          postalAddress: userOrganisation.postalAddress,
          organisationStatus: userOrganisation.status,
        };
      }

      res.status(200).json({
        success: true,
        message: "Login successful",
        accessToken: accessToken,
        refreshToken: refreshToken,
        user: responseData,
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

exports.refresh_token = async (req, res) => {
  const refreshToken = req.headers['refresh-token']

  if (!refreshToken) {
    return res.status(401).json({ msg: "No refresh token provided." });
  }

  try {
    const decoded = jwt.verify(refreshToken, process.env.REFRESH_TOKEN_SECRET);

    const user = await User.findById(decoded.user_id);
    if (!user || user.refreshToken !== refreshToken) {
      return res.status(403).json({ msg: "Invalid refresh token" });
    }
    const userOrganisation = await findUserOrganisation(user._id);

    const payload = {
      user_id: user._id,
      email: user.email,
      role: user.role,
      entity_id: user.entity_id,
      organisation_id: userOrganisation ? userOrganisation._id : null, 
    };

    const accessToken = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: "15m",
      algorithm: "HS256",
    });

    res.setHeader('Authorization', `Bearer ${accessToken}`);

    res.status(200).json({
      success: true,
      message: "Received new access token",
      token: accessToken,
    });
  } catch (error) {
    console.error("Refresh Token Error:", error);
    res.status(403).json({
      success: false,
      message: "Invalid refresh token",
      error: error.message,
    });
  }
};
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
      { user_id: user._id }, 
      process.env.JWT_SECRET, 
      { expiresIn: '15m' } 
    );

    const resetLink = `https://workleisure.in/resetPassword?token=${token}`;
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

exports.verifyEmail = async (req, res) => {
  const { token } = req.params;

  if (!token) {
    return res.status(400).json({
      success: false,
      message: "Token is required.",
    });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await User.findById(decoded.user_id);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User not found",
      });
    }

    user.isVerified = true;
    await user.save();

    return res.status(200).json({
      success: true,
      message: "Email verified successfully.",
    });
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired token.",
    });
  }
};


//Testing not done yet will test for protecting global routes
// exports.protect = async (req, res, next) => {
//   try {
//     let token;
//     if (req.headers.authorization && req.headers.authorization.startsWith("Bearer")) {
//       token = req.headers.authorization.split(" ")[1];
//     }

//     if (!token) {
//       return res.status(401).json({ success: false, message: "Not authorized, token missing" });
//     }

//     const decoded = jwt.verify(token, process.env.JWT_SECRET);

//     // notice: you stored user_id in the payload, not "id"
//     const user = await User.findById(decoded.user_id);
//     if (!user) {
//       return res.status(401).json({ success: false, message: "User not found" });
//     }

//     req.user = { user_id: user._id, email: user.email };
//     next();
//   } catch (err) {
//     console.error(err);
//     return res.status(401).json({ success: false, message: "Not authorized, invalid token" });
//   }
// };
