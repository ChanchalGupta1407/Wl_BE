require("dotenv").config();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Entity = require("../models/entity");
const Organisation = require("../models/organisation")
const Table = require("../models/tables");
const mongoose = require("mongoose");
const { sendEmail, sendEmailForVerification } = require("../helper/emailSend");
// const { sendOTP, verifyOTP } = require("../config/firebaseConfig");

// Register Functions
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
      role,
      entity_name,
      address,
      companyName
    } = req.body;

     const userRole = role || "entity_manager";
    
    // Handle name assignment for organizations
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
    });

    const newUser = await user.save({ session });

    if (userRole === "professional") {
      const token = jwt.sign(
        { user_id: newUser._id },
        process.env.JWT_SECRET,
        { expiresIn: "2h" }
      );
      console.log(token)
      const verificationLink = `https://workleisure.in/verify-email/${token}`;
      await sendEmailForVerification(email, verificationLink);
    }

    if (userRole === "entity_manager") {
      if (!entity_name || !address) {
        await session.abortTransaction();
        session.endSession();
        return res.status(400).json({ success: false, message: "Entity Name and Address are required." });
      }

      const entity = new Entity({
        name: entity_name,
        address,
        email: email,
        contact_no: contact_no,
        status: "Closed",
        owner: newUser._id,
      });
      const newEntity = await entity.save({ session });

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

      const verificationLink = `https://workleisure.in/verify-email/${token}`;
      sendEmailForVerification(email, verificationLink);
    }

    // Organisation Section 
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

      newUser.organisation_id = newOrg._id;
      await newUser.save({ session });

      // Token generation for organisations
     const orgToken = jwt.sign(
  { 
    user_id: newUser._id,
    organisation_id: newOrg._id   
  },
  process.env.JWT_SECRET,
  { expiresIn: "2h" }
);
  
      try {
        const verificationLink = `https://workleisure.in/verify-email/${orgToken}`;
        await sendEmailForVerification(email, verificationLink);
      } catch (emailErr) {
        console.error("Email sending failed:", emailErr);
      }
    }

    await session.commitTransaction();
    session.endSession();

    const response = {
      success: true,
      message: "User created successfully. Please check your email for verification.",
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
    if (newUser.organisation_id) response.body.organisation_id = newUser.organisation_id;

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

exports.updateOrganisationProfile = async (req, res) => {
  try {
  
    
    // Use user_id to find the user document
    const userId = req.user.user_id;
    const user = await User.findById(userId);
    
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    
    // Get organisation ID from user document
    const organisationId = user.organisation_id;
    
    if (!organisationId) {
      return res.status(400).json({
        success: false,
        message: "Organisation ID not found for this user"
      });
    }

    const { companyType, gstNumber, companyWebsite, companylinkedin, instagram, postalAddress } = req.body;

    // Map fields to schema
    const updateData = {
      companyType,
      gstNumber,
      website: companyWebsite,
      linkedin: companylinkedin,
      instagram,
      postalAddress,
      status: "Pending"
    };

    const organisation = await Organisation.findByIdAndUpdate(
      organisationId,
      updateData,
      { new: true }
    );

    if (!organisation) {
      return res.status(404).json({ success: false, message: "Organisation not found" });
    }

    const token = jwt.sign(
      { organisation_id: organisation._id },
      process.env.JWT_SECRET,
      { expiresIn: "2h" }
    );

    const verificationLink = `https://workleisure.in/verify-organisation/${token}`;
    sendEmailForVerification(organisation.email, verificationLink);

    res.status(200).json({
      success: true,
      message: "Organisation profile updated successfully. Verification email sent.",
      body: organisation
    });

  } catch (err) {
    console.error(err.message);
    res.status(500).json({
      success: false,
      message: "Error updating Organisation profile",
      error: err.message,
    });
  }
};


// Updated login function to support both entity managers and organizations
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
      const payload = {
        user_id: user._id,
        email: user.email,
        role: user.role,
        entity_id: user.entity_id,
        organisation_id: user.organisation_id, 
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

      // Prepare response data based on user role
      let responseData = {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        isNewUser: user.isNewUser,
      };

      // If user is entity manager, include entity data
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

      // If user is organization, include organization data
      if (user.role === "organisation" && user.organisation_id) {
        // Fetch organization details if needed
        const organisation = await Organisation.findById(user.organisation_id);
        if (organisation) {
          responseData = {
            ...responseData,
            organisation_id: user.organisation_id,
            companyName: organisation.companyName,
            companyType: organisation.companyType,
            gstNumber: organisation.gstNumber,
            companyWebsite: organisation.companyWebsite,
            companylinkedin: organisation.companylinkedin,
            instagram: organisation.instagram,
            postalAddress: organisation.postalAddress,
            organisationStatus: organisation.status,
          };
        } else {
          responseData.organisation_id = user.organisation_id;
        }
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

//refresh-token function
//refresh-token function - Updated to support organizations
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

    const payload = {
      user_id: user._id,
      email: user.email,
      role: user.role,
      entity_id: user.entity_id,
      organisation_id: user.organisation_id, // Added for organization support
    };

    const accessToken = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: "15m",
      algorithm: "HS256",
    });

    res.setHeader('Authorization', `Bearer ${accessToken}`);

    res.status(200).json({
      success: true,
      message: "Received new access token",
      accessToken: accessToken,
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

// reset password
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

// verify Email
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
}