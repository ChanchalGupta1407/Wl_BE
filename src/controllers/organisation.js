const jwt = require("jsonwebtoken");
const User = require("../models/user");
const Organisation = require("../models/organisation");
const {sendEmailForVerification } = require("../helper/emailSend");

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
    
    const userOrganisation = await findUserOrganisation(userId);
    
    if (!userOrganisation) {
      return res.status(400).json({
        success: false,
        message: "No organisation found for this user"
      });
    }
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

    //It is for reference only we can change in future according to our use case 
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


//SuperAdmin Routes for managing the orgainisation 
exports.getPendingOrganisations = async (req, res) => {
  try {
    const pendingOrganisations = await Organisation.find({ status: "Pending" })
      .populate('owner', 'name email contact_no')
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      message: "Pending organisations fetched successfully",
      body: pendingOrganisations
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({
      success: false,
      message: "Error fetching pending organisations",
      error: err.message,
    });
  }
};

exports.verifyOrganisation = async (req, res) => {
  try {
    const { organisationId } = req.params;
    const { status, remarks } = req.body; 

    if (!["Verified", "Rejected"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Status must be either 'Verified' or 'Rejected'"
      });
    }

    const organisation = await Organisation.findByIdAndUpdate(
      organisationId,
      { 
        status,
        verificationRemarks: remarks || null,
        verifiedAt: status === "Verified" ? new Date() : null
      },
      { new: true }
    ).populate('owner', 'name email');

    if (!organisation) {
      return res.status(404).json({
        success: false,
        message: "Organisation not found"
      });
    }

    // in future we can send Send email notification to organisation owner about verification status

    res.status(200).json({
      success: true,
      message: `Organisation ${status.toLowerCase()} successfully`,
      body: organisation
    });

  } catch (err) {
    console.error(err.message);
    res.status(500).json({
      success: false,
      message: "Error verifying organisation",
      error: err.message,
    });
  }
};