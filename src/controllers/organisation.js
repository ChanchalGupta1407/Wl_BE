
const User = require("../models/user");
const Organisation = require("../models/organisation")

exports.updateOrganisationProfile = async (req, res) => {
  try {
    const userId = req.user.user_id;
    const user = await User.findById(userId);
    
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    
 
    const organisationId = user.organisation_id;
    
    if (!organisationId) {
      return res.status(400).json({
        success: false,
        message: "Organisation ID not found for this user"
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
