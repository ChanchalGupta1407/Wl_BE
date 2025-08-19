const jwt = require("jsonwebtoken");
const User = require("../models/user");
const mongoose = require('mongoose');


const auth = async (req, res, next) => {
  const token = req.headers.authorization && req.headers.authorization.split(" ")[1];

  if (!token) {
    return res.status(401).json({ msg: "No token, authorization denied" });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    let entityId = null;
    let organisationId = null;

     let user = null;
    if (!decoded.isOtpAuth) {
      user = await User.findById(decoded.user_id)
        .select("-password")
        .populate("entity_id", "_id name")
        .populate("organisation_id", "_id companyName");

         if (!user) {
        return res.status(401).json({ msg: "Token is not valid" });
      }


    entityId = mongoose.Types.ObjectId.isValid(decoded.entity_id)
        ? new mongoose.Types.ObjectId(decoded.entity_id)
        : null;

      organisationId = decoded.organisation_id && mongoose.Types.ObjectId.isValid(decoded.organisation_id)
        ? new mongoose.Types.ObjectId(decoded.organisation_id)
        : null;
    }

    if (decoded.isOtpAuth) {
      user = await User.findById(decoded.user_id).select("_id name email role");
      
      if (!user) {
        return res.status(401).json({ msg: "Token is not valid" });
      }
    }

    req.user = {
      user_id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      entity_id: entityId,
      organisation_id: organisationId || (user.organisation_id ? user.organisation_id._id : null),
      isOtpAuth: decoded.isOtpAuth || false
    };
    
    req.entityId = entityId;

    next();
  } catch (err) {
    console.error("Auth Middleware Error:", err);
    res.status(401).json({ msg: "Token is not valid", error: err.message });
  }
};

module.exports = auth;
