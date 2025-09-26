const { processAudit } = require("../helper/auditHelper");
const Audit = require("../models/audit");
const Entity = require("../models/entity");
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { isValidObjectId } = require('../utils/validationHelpers');

/**
 * @description Creates a new audit log entry in the system.
 * @route POST /api/audits
 * @param {object} req - The request object containing the audit details.
 * @param {object} res - The response object.
 */
exports.createAudit = asyncErrorHandler(async function (req, res) {
  const audit = await Audit.create(req.body);
  success(res, 200, 'Audit created successfully', { data: audit });
});
/**
 * @description Retrieves all audit log entries associated with a specific entity ID.
 * @route GET /api/audits/entity/:id
 * @param {object} req - The request object containing the entity ID in params.
 * @param {object} res - The response object.
 */
exports.getAuditReportByEntityId = asyncErrorHandler(async function (req, res) {
  // const restaurantId = req.user.id;
  const entityId = req.params.id;

  if (!isValidObjectId(entityId)) {
    return error(res, 400, 'Invalid Entity ID.');
  }

  const query = { entity_id: entityId };
  const audits = await Audit.find(query);
  success(res, 200, 'Audit report fetched successfully', { data: audits });
});
/**
 * @description Retrieves all audit log entries with filtering, sorting, and pagination options.
 * @route GET /api/audits
 * @param {object} req - The request object containing query parameters for filtering (userId, entityId, action, startDate, endDate), pagination (page, limit), and sorting.
 * @param {object} res - The response object.
 */
exports.getAllAudits = asyncErrorHandler(async function (req, res) {
  const { page = 1, limit = 10, userId, entityId, action, startDate, endDate } = req.query;

  let query = {};
  if (userId) {
    if (!isValidObjectId(userId)) {
      return error(res, 400, 'Invalid User ID.');
    }
    query.user = userId;
  }
  if (entityId) {
    if (!isValidObjectId(entityId)) {
      return error(res, 400, 'Invalid Entity ID.');
    }
    query.entity = entityId;
  }
  if (action) {
    query.action = action;
  }
  if (startDate || endDate) {
    query.timestamp = {};
    if (startDate) {
      query.timestamp.$gte = new Date(startDate);
    }
    if (endDate) {
      query.timestamp.$lte = new Date(endDate);
    }
  }

  const skip = (page - 1) * limit;

  const audits = await Audit.find(query)
    .populate('user', 'name email')
    .populate('entity', 'name')
    .sort({ timestamp: -1 })
    .skip(skip)
    .limit(limit)
    .exec();

  const totalAudits = await Audit.countDocuments(query);

  success(res, 200, "Successfully fetched audit logs", {
    currentPage: page,
    totalPages: Math.ceil(totalAudits / limit),
    totalAudits,
    data: audits
  });
});
/**
 * @description Processes and verifies an audit, likely for integrity checks or compliance purposes.
 * This function interacts with an external audit processing helper.
 * @route POST /api/audits/verify
 * @param {object} req - The request object containing the audit data to be verified.
 * @param {object} res - The response object.
 */
exports.getAuditVerfied = asyncErrorHandler(async function (req, res) {
  const response = await processAudit(req.body);
  success(res, 200, 'Audit verified successfully', { data: response });
});
