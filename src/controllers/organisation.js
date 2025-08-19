const jwt = require("jsonwebtoken");
const User = require("../models/user");
const Organisation = require("../models/organisation");
const { sendEmail, sendEmailForVerification } = require("../helper/emailSend");

const findUserOrganisation = async (userId) => {
  return await Organisation.findOne({
    $or: [
      { owner: userId },
      { employees: userId }
    ]
  });
};

exports.updateOrganisationProfile = async (req, res) => {
  try {
    const userId = req.user.user_id;
    const user = await User.findById(userId);
    
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    
    // FIXED: Find organisation dynamically instead of using user.organisation_id
    const userOrganisation = await findUserOrganisation(userId);
    
    if (!userOrganisation) {
      return res.status(400).json({
        success: false,
        message: "No organisation found for this user"
      });
    }

    // Check if user is the owner of the organisation
    if (userOrganisation.owner.toString() !== userId.toString()) {
      return res.status(403).json({
        success: false,
        message: "Only organisation owner can update profile"
      });
    }

    const { companyType, gstNumber, companyWebsite, companylinkedin, instagram, postalAddress } = req.body;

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
      userOrganisation._id,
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
    await sendEmailForVerification(organisation.email, verificationLink);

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