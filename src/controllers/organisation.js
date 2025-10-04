const jwt = require("jsonwebtoken");
const User = require("../models/user");
const Organisation = require("../models/organisation");
const { sendEmailForVerification } = require("../helper/emailSend");
const asyncErrorHandler = require("../utils/asyncErrorHandler");
const { success, error } = require("../utils/responseHandler");
const { isValidObjectId } = require("../utils/validationHelpers");

const findUserOrganisation = async (userId) => {
  return await Organisation.findOne({
    $or: [{ owner: userId }, { employees: userId }],
  });
};

exports.updateOrganisationProfile = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id;

  if (!isValidObjectId(userId)) {
    return error(res, 400, "Invalid User ID.");
  }

  const user = await User.findById(userId);

  if (!user) {
    return error(res, 404, "User not found");
  }

  const userOrganisation = await findUserOrganisation(userId);

  if (!userOrganisation) {
    return error(res, 400, "No organisation found for this user");
  }
  if (userOrganisation.owner.toString() !== userId.toString()) {
    return error(res, 403, "Only organisation owner can update profile");
  }

  const {
    companyType,
    gstNumber,
    companyWebsite,
    companylinkedin,
    instagram,
    postalAddress,
  } = req.body;

  const updateData = {
    companyType,
    gstNumber,
    website: companyWebsite,
    linkedin: companylinkedin,
    instagram,
    postalAddress,
    status: "Pending",
  };

  const organisation = await Organisation.findByIdAndUpdate(
    userOrganisation._id,
    updateData,
    { new: true },
  );

  if (!organisation) {
    return error(res, 404, "Organisation not found");
  }

  const token = jwt.sign(
    { organisation_id: organisation._id },
    process.env.JWT_SECRET,
    { expiresIn: "2h" },
  );

  //It is for reference only we can change in future according to our use case
  const verificationLink = `https://workleisure.in/verify-organisation/${token}`;
  await sendEmailForVerification(organisation.email, verificationLink);

  success(
    res,
    200,
    "Organisation profile updated successfully. Verification email sent.",
    { body: organisation },
  );
});

//SuperAdmin Routes for managing the orgainisation
exports.getPendingOrganisations = asyncErrorHandler(async (req, res) => {
  const pendingOrganisations = await Organisation.find({ status: "Pending" })
    .populate("owner", "name email contact_no")
    .sort({ createdAt: -1 });

  success(res, 200, "Pending organisations fetched successfully", {
    body: pendingOrganisations,
  });
});
exports.verifyOrganisation = asyncErrorHandler(async (req, res) => {
  const { organisationId } = req.params;
  const { status, remarks } = req.body;

  if (!isValidObjectId(organisationId)) {
    return error(res, 400, "Invalid Organisation ID.");
  }

  if (!["Verified", "Rejected"].includes(status)) {
    return error(res, 400, "Status must be either 'Verified' or 'Rejected'");
  }

  const organisation = await Organisation.findByIdAndUpdate(
    organisationId,
    {
      status,
      verificationRemarks: remarks || null,
      verifiedAt: status === "Verified" ? new Date() : null,
    },
    { new: true },
  ).populate("owner", "name email");

  if (!organisation) {
    return error(res, 404, "Organisation not found");
  }

  // in future we can send Send email notification to organisation owner about verification status

  success(res, 200, `Organisation ${status.toLowerCase()} successfully`, {
    body: organisation,
  });
});
