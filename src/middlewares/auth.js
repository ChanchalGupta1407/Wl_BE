const jwt = require("jsonwebtoken");
const User = require("../models/user");
const Organisation = require("../models/organisation");
const mongoose = require('mongoose');

// Helper function to find user's organisation
const findUserOrganisation = async (userId) => {
  return await Organisation.findOne({
    $or: [
      { owner: userId },
      { employees: userId }
    ]
  }).select("_id companyName");
};

const auth = async (req, res, next) => {
  const token = req.headers.authorization && req.headers.authorization.split(" ")[1];

  if (!token) {
    return res.status(401).json({ msg: "No token, authorization denied" });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    let entityId = null;
    let organisationId = null;
    let organisationData = null;

    let user = null;
    if (!decoded.isOtpAuth) {
      // FIXED: Remove .populate("organisation_id") since field won't exist
      user = await User.findById(decoded.user_id)
        .select("-password")
        .populate("entity_id", "_id name");

      if (!user) {
        return res.status(401).json({ msg: "Token is not valid" });
      }

      // Handle entity_id
      entityId = mongoose.Types.ObjectId.isValid(decoded.entity_id)
        ? new mongoose.Types.ObjectId(decoded.entity_id)
        : null;

      // FIXED: Find organisation dynamically instead of using user.organisation_id
      if (user.role === "organisation" || user.role === "employee") {
        organisationData = await findUserOrganisation(user._id);
        organisationId = organisationData ? organisationData._id : null;
      }

      // FALLBACK: If organisation_id is in JWT token (for backward compatibility)
      if (!organisationId && decoded.organisation_id && mongoose.Types.ObjectId.isValid(decoded.organisation_id)) {
        organisationId = new mongoose.Types.ObjectId(decoded.organisation_id);
        // Also fetch the organisation data for consistency
        organisationData = await Organisation.findById(organisationId).select("_id companyName");
      }
    }

    if (decoded.isOtpAuth) {
      user = await User.findById(decoded.user_id).select("_id name email role");
      
      if (!user) {
        return res.status(401).json({ msg: "Token is not valid" });
      }

      // For OTP auth, also find organisation if user is organisation/employee
      if (user.role === "organisation" || user.role === "employee") {
        organisationData = await findUserOrganisation(user._id);
        organisationId = organisationData ? organisationData._id : null;
      }
    }

    req.user = {
      user_id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      entity_id: entityId,
      organisation_id: organisationId,
      organisation_data: organisationData, // Add organisation data for convenience
      isOtpAuth: decoded.isOtpAuth || false
    };
    
    req.entityId = entityId;
    req.organisationId = organisationId; // Add this for convenience

    next();
  } catch (err) {
    console.error("Auth Middleware Error:", err);
    res.status(401).json({ msg: "Token is not valid", error: err.message });
  }
};

module.exports = auth;