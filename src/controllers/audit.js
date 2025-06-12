const { processAudit } = require("../helper/auditHelper");
const Audit = require("../models/audit");
const Entity = require("../models/restaurant");

exports.createAudit = async function (req, res) {
  try {
    const audit = await Audit.create(req.body);
    await audit.save(); // it will create redundant in code 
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

exports.getAuditReportByEntityId = async function (req, res) {
  try {
    // const restaurantId = req.user.id;
    const entityId = req.params.id;
    const query = { entity_id: entityId };
    const audits = await Audit.find(query);
    res.status(200).json({
      success: true,
      data: audits,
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
    const { from, to, entity_name, page = 1, limit = 10 } = req.query;
    const query = {};
    if (from && to) {
      query.createdAt = {
        $gte: new Date(from),
        $lte: new Date(to),
      };
    } else if (from) {
      query.createdAt = { $gte: new Date(from) };
    } else if (to) {
      query.createdAt = { $lte: new Date(to) };
    }
    if (entity_name) {
      query.entityName = { $regex: entity_name, $options: "i" }; 
    }
    const skip = (page - 1) * limit;
    const audits = await Audit.find(query)
      .skip(skip)
      .limit(parseInt(limit))
      .sort({ createdAt: -1 });
    const auditCount = await Audit.countDocuments(query);
    res.status(200).json({
      sucess: true,
      message: "all audits fetched successfully",
      data: audits,
      totalDocuments: auditCount,        
      currentPage: page, 
      auditsPerPage: limit  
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
      message: "An error has occured in verifying the audit",
      error: err.message,
    });
  }
};
