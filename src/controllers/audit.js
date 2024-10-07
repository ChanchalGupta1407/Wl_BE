const { processAudit } = require("../helper/auditHelper");
const Audit = require("../models/audit");
const Restaurant = require("../models/restaurant");

exports.createAudit = async function (req, res) {
  try {
    const audit = await Audit.create(req.body);
    await audit.save();
    res.status(200).json({
      sucess: true,
      data: audit,
    });
  } catch (err) {
    res.status(500).json({
      sucess: false,
      message: "An error has occured in creating the audit",
      error: err.message,
    });
  }
};

exports.getAuditReportByRestaurantId = async function (req, res) {
  try {
    // const restaurantId = req.user.id;
    const restaurantId = req.params.id;
    const query = { restaurant_id: restaurantId };
    const audit = await Audit.find(query);

    res.status(200).json({
      success: true,
      data: audit,
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: "An error has occurred in getting the audit report by id",
      error: err.message,
    });
  }
};

exports.getAllAudits = async function (req, res) {
  try {
    const audits = await Audit.find();
    const auditCount = await Audit.countDocuments();

    res.status(200).json({
      sucess: true,
      count: auditCount,
      data: audits,
    });
  } catch (err) {
    res.status(500).json({
      sucess: false,
      message: "An error has occured in getting all the audits",
      error: err.message,
    });
  }
};

exports.getAuditVerfied = async function (req, res) {
  try {
    const response = await processAudit(req.body);

    res.status(200).json({
      sucess: true,
      data: response,
    });
  } catch (err) {
    console.log("ERROR >>>>> ", err);
    res.status(500).json({
      sucess: false,
      message: "An error has occured in verifing the audit",
      error: err.message,
    });
  }
};
