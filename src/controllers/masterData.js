const MasterData = require('../models/masterData');
const Entity = require('../models/entity');
const mongoose = require('mongoose');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { validateRequiredFields, isValidObjectId } = require('../utils/validationHelpers');

/**
 * @description Creates a new master data entry in the system. This can be used to add new amenities, space types, categories, cuisines, etc.
 * @route POST /api/masterdata
 * @param {object} req - The request object containing the master data fields (type, value, description, isActive, icon).
 * @param {object} res - The response object.
 */
exports.createMasterData = asyncErrorHandler(async (req, res) => {
  const { type, value, description, isActive, icon } = req.body;

  const validationError = validateRequiredFields(req.body, ['type', 'value']);
  if (validationError) {
    return error(res, 400, validationError);
  }

  const masterData = new MasterData({
    type,
    value,
    description,
    isActive,
    icon,
  });

  await masterData.save();
  success(res, 201, 'Master data created successfully', { data: masterData });
});

/**
 * @description Retrieves all master data entries, optionally filtered by type. This allows fetching all amenities, all space types, etc.
 * @route GET /api/masterdata
 * @param {object} req - The request object, optionally containing a 'type' query parameter.
 * @param {object} res - The response object.
 */
exports.getMasterData = asyncErrorHandler(async (req, res) => {
  const { type } = req.query;

  // ✅ Always fetch only active & non-deleted records
  const query = {
    status: 'Active',
    isDeleted: false, // 👈 exclude soft-deleted records
  };

  if (type) {
    query.type = type;
  }

  const masterData = await MasterData.find(query);

  success(res, 200, 'Master data fetched successfully', { masterData });
});



/**
 * @description Retrieves a single master data entry by its unique ID.
 * @route GET /api/masterdata/:id
 * @param {object} req - The request object containing the ID of the master data entry.
 * @param {object} res - The response object.
 */
exports.getMasterDataById = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return error(res, 400, 'Invalid Master Data ID');
  }

  const masterData = await MasterData.findById(id);
  if (!masterData) {
    return error(res, 404, 'Master data entry not found');
  }
  success(res, 200, 'Master data entry fetched successfully', { masterData });
});

/**
 * @description Updates an existing master data entry identified by its ID.
 * @route PUT /api/masterdata/:id
 * @param {object} req - The request object containing the ID and updated master data fields.
 * @param {object} res - The response object.
 */
exports.updateMasterData = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const { type, value, description, isActive, icon } = req.body;

  if (!isValidObjectId(id)) {
    return error(res, 400, 'Invalid Master Data ID');
  }

  const masterData = await MasterData.findByIdAndUpdate(
    id,
    { type, value, description, isActive, icon },
    { new: true, runValidators: true },
  );

  if (!masterData) {
    return error(res, 404, 'Master data entry not found');
  }
  success(res, 200, 'Master data entry updated successfully', { masterData });
});

/**
 * @description Deletes a master data entry identified by its ID.
 * @route DELETE /api/masterdata/:id
 * @param {object} req - The request object containing the ID of the master data entry to delete.
 * @param {object} res - The response object.
 */
exports.deleteMasterData = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return error(res, 400, 'Invalid Master Data ID');
  }

  //  First, check if the record exists
  const masterData = await MasterData.findById(id);
  if (!masterData) {
    return error(res, 404, 'Master data entry not found');
  }

  //  Prevent re-deleting the same record
  if (masterData.isDeleted) {
    return error(res, 400, 'Master data entry already soft deleted');
  }

  //  Perform soft delete
  masterData.isDeleted = true;
  await masterData.save();

  success(res, 200, 'Master data entry soft deleted successfully', {
    body: masterData,
  });
});



/**
 * @description Allows an entity to select multiple master data items (amenities or space types) and associate them with its profile.
 * These selections are initially set to 'Pending' status, awaiting admin approval.
 * @route POST /api/masterdata/entity/choose
 * @param {object} req - The request object containing 'masterDataIds' (array of IDs) and 'type' ('Amenity' or 'SpaceType').
 * @param {object} res - The response object.
 */
exports.chooseMasterDataForEntity = asyncErrorHandler(async (req, res) => {
  const { masterDataIds, type } = req.body; // array of master data IDs
  const entityId = req.user.entity_id;

  if (
    !masterDataIds ||
    !Array.isArray(masterDataIds) ||
    masterDataIds.some((id) => !isValidObjectId(id))
  ) {
    return error(res, 400, 'Please provide a valid list of master data IDs.');
  }

  if (!isValidObjectId(entityId)) {
    return error(res, 400, 'Invalid Entity ID.');
  }

  let masterDataWithStatus;
  let updateField;
  if (type === 'Amenity') {
    updateField = 'amenities';
    masterDataWithStatus = masterDataIds.map((id) => ({
      amenity: new mongoose.Types.ObjectId(id),
      status: 'Pending',
    }));
  } else if (type === 'SpaceType') {
    updateField = 'spacetypes';
    masterDataWithStatus = masterDataIds.map((id) => ({
      spacetype: new mongoose.Types.ObjectId(id),
      status: 'Pending',
    }));
  } else {
    return error(res, 400, 'Invalid master data type.');
  }

  const updatedEntity = await Entity.findByIdAndUpdate(
    entityId,
    { [updateField]: masterDataWithStatus },
    { new: true },
  );

  if (!updatedEntity) {
    return error(res, 404, 'Entity not found or update failed.');
  }

  success(res, 200, 'Master data chosen successfully. Awaiting admin approval.', {
    data: updatedEntity,
  });
});

/**
 * @description Retrieves the master data (amenities or space types) associated with a specific entity, filtered by type.
 * @route GET /api/masterdata/entity/:entityId
 * @param {object} req - The request object containing 'entityId' in params and 'type' in query.
 * @param {object} res - The response object.
 */
exports.getMasterDataByEntityId = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;
  const { type } = req.query;

  if (!isValidObjectId(entityId)) {
    return error(res, 400, 'Invalid Entity ID.');
  }

  let populateField;
  if (type === 'Amenity') {
    populateField = 'amenities.amenity';
  } else if (type === 'SpaceType') {
    populateField = 'spacetypes.spacetype';
  } else {
    return error(res, 400, 'Invalid master data type.');
  }

  const entity = await Entity.findById(entityId).populate(populateField);

  if (!entity) {
    return error(res, 404, 'Entity was not found');
  }

  success(res, 200, 'Fetched all the master data for this Entity.', {
    masterData: type === 'Amenity' ? entity.amenities : entity.spacetypes,
  });
});

/**
 * @description Allows an administrator to update the status (Approved/Rejected) of a master data item (amenity or space type) that an entity has chosen.
 * @route PUT /api/masterdata/entity/:entityId/status/:masterDataId
 * @param {object} req - The request object containing 'entityId', 'masterDataId' in params and 'status', 'type' in body.
 * @param {object} res - The response object.
 */
exports.updateEntityMasterDataStatus = asyncErrorHandler(async (req, res) => {
  const { entityId, masterDataId } = req.params;
  const { status, type } = req.body; // 'Approved' or 'Rejected'

  if (!isValidObjectId(entityId) || !isValidObjectId(masterDataId)) {
    return error(res, 400, 'Invalid ID format.');
  }

  if (!['Approved', 'Rejected'].includes(status)) {
    return error(res, 400, "Status must be either 'Approved' or 'Rejected'");
  }

  let updateField;
  let populateField;
  if (type === 'Amenity') {
    updateField = 'amenities';
    populateField = 'amenities.amenity';
  } else if (type === 'SpaceType') {
    updateField = 'spacetypes';
    populateField = 'spacetypes.spacetype';
  } else {
    return error(res, 400, 'Invalid master data type.');
  }

  const updatedEntity = await Entity.findOneAndUpdate(
    {
      _id: entityId,
      [`${updateField}.${type === 'Amenity' ? 'amenity' : 'spacetype'}`]: masterDataId,
    },
    { $set: { [`${updateField}.$.status`]: status } },
    { new: true },
  ).populate(populateField);

  if (!updatedEntity) {
    return error(res, 404, 'Entity or master data not found');
  }

  success(res, 200, `Master data status updated to ${status}`, {
    data: updatedEntity,
  });
});

// Exports are already defined using exports.functionName
