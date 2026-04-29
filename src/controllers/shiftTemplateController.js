const ShiftTemplate = require('../models/shiftTemplate');
const ErrorHandler = require('../utils/errorHandler');
const asyncErrorHandler = require('../utils/asyncErrorHandler');

// Get all shift templates (Global + Entity specific)
exports.getShiftTemplates = asyncErrorHandler(async (req, res, next) => {
  const entityId = req.user.entity_id;

  if (!entityId) {
    return next(new ErrorHandler('Entity ID is required', 400));
  }

  const templates = await ShiftTemplate.find({
    $or: [{ isGlobal: true }, { entityId: entityId }],
  }).sort({ isGlobal: -1, name: 1 }); // Globals first

  res.status(200).json({
    success: true,
    count: templates.length,
    templates,
  });
});

// Create a new custom shift template
exports.createShiftTemplate = asyncErrorHandler(async (req, res, next) => {
  const entityId = req.user.entity_id;
  const { name, open, close } = req.body;

  if (!entityId) {
    return next(new ErrorHandler('Entity ID is required', 400));
  }

  if (!name || !open || !close) {
    return next(new ErrorHandler('Please provide name, open time, and close time', 400));
  }

  const template = await ShiftTemplate.create({
    name,
    open,
    close,
    entityId,
    isGlobal: false, // Custom templates are not global by default
  });

  res.status(201).json({
    success: true,
    template,
  });
});

// Delete a custom shift template
exports.deleteShiftTemplate = asyncErrorHandler(async (req, res, next) => {
  const entityId = req.user.entity_id;
  const { id } = req.params;

  if (!entityId) {
    return next(new ErrorHandler('Entity ID is required', 400));
  }

  const template = await ShiftTemplate.findById(id);

  if (!template) {
    return next(new ErrorHandler('Shift template not found', 404));
  }

  if (template.isGlobal) {
    return next(new ErrorHandler('Cannot delete a global shift template', 403));
  }

  if (template.entityId.toString() !== entityId.toString()) {
    return next(new ErrorHandler('Not authorized to delete this template', 403));
  }

  await template.deleteOne();

  res.status(200).json({
    success: true,
    message: 'Shift template deleted',
  });
});
