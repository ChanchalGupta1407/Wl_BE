const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const Entity = require('../models/entity');
const mongoose = require('mongoose');
const { invalidateEntityCache } = require('../utils/cache');

// Helper function to find and update audit status for nested arrays
const updateNestedAuditStatus = async (
  entityId,
  arrayName,
  itemId,
  newStatus,
  rejectionReason = '',
  refFieldName, // New argument
) => {
  const updateQuery = {};
  updateQuery[`${arrayName}.$[elem].status`] = newStatus;
  updateQuery[`${arrayName}.$[elem].isVerified`] = newStatus === 'Approved';
  updateQuery[`${arrayName}.$[elem].verificationResult`] = rejectionReason;

  const targetId = mongoose.Types.ObjectId.isValid(itemId)
    ? new mongoose.Types.ObjectId(itemId)
    : itemId;

  const entity = await Entity.findOneAndUpdate(
    { _id: entityId },
    { $set: updateQuery },
    {
      new: true,
      arrayFilters: [
        {
          $or: [{ 'elem._id': targetId }, { [`elem.${refFieldName}`]: targetId }],
        },
      ],
    },
  );
  if (entity) invalidateEntityCache(entityId);
  return entity;
};

// Helper function to find and update audit status for GST object
const updateGstAuditStatus = async (entityId, newStatus, rejectionReason = '') => {
  const updateQuery = {};
  updateQuery['gst.status'] = newStatus;
  updateQuery['gst.isVerified'] = newStatus === 'Approved';
  updateQuery['gst.verificationResult'] = rejectionReason;

  const entity = await Entity.findByIdAndUpdate(entityId, { $set: updateQuery }, { new: true });
  if (entity) invalidateEntityCache(entityId);
  return entity;
};

// @desc    Get all entities with pending audits (amenities, spacetypes, GST)
// @route   GET /api/admin/audits/pending
// @access  Admin
exports.getAllAudits = asyncErrorHandler(async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const { fromDate, toDate, search, status } = req.query;
  const skip = (page - 1) * limit;

  const pipeline = [];

  // 1. Initial Match for createdAt and entity name search
  let initialMatch = {};
  if (fromDate || toDate) {
    initialMatch.createdAt = {};
    if (fromDate) initialMatch.createdAt.$gte = new Date(fromDate);
    if (toDate) initialMatch.createdAt.$lte = new Date(toDate);
  }
  if (search) {
    initialMatch.name = new RegExp(search, 'i');
  }
  if (Object.keys(initialMatch).length > 0) {
    pipeline.push({ $match: initialMatch });
  }

  // 2. Unwind amenities and populate
  pipeline.push(
    { $unwind: { path: '$amenities', preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from: 'masterdata',
        localField: 'amenities.amenity',
        foreignField: '_id',
        as: 'amenities.amenityDetails',
      },
    },
    { $unwind: { path: '$amenities.amenityDetails', preserveNullAndEmptyArrays: true } },
  );

  // 3. Unwind spacetypes and populate
  pipeline.push(
    { $unwind: { path: '$spacetypes', preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from: 'masterdata',
        localField: 'spacetypes.spacetype',
        foreignField: '_id',
        as: 'spacetypes.spacetypeDetails',
      },
    },
    { $unwind: { path: '$spacetypes.spacetypeDetails', preserveNullAndEmptyArrays: true } },
  );

  // 4. Add fields for easier filtering (amenity.value, spacetype.value)
  pipeline.push({
    $addFields: {
      'amenities.amenity.value': '$amenities.amenityDetails.value',
      'spacetypes.spacetype.value': '$spacetypes.spacetypeDetails.value',
    },
  });

  // 5. Apply search and status filters on unwound and populated data
  let postLookupMatch = {};
  if (search) {
    const searchRegex = new RegExp(search, 'i');
    postLookupMatch.$or = [
      { name: searchRegex },
      { 'amenities.amenity.value': searchRegex },
      { 'spacetypes.spacetype.value': searchRegex },
    ];
  }
  if (status) {
    const statusQuery = {
      $or: [
        { 'amenities.status': status },
        { 'spacetypes.status': status },
        { 'gst.status': status },
      ],
    };
    if (postLookupMatch.$or) {
      postLookupMatch.$and = [postLookupMatch.$or, statusQuery];
      delete postLookupMatch.$or;
    } else {
      postLookupMatch = { ...postLookupMatch, ...statusQuery };
    }
  }
  if (Object.keys(postLookupMatch).length > 0) {
    pipeline.push({ $match: postLookupMatch });
  }

  // 6. Group back to original entity structure
  pipeline.push({
    $group: {
      _id: '$_id',
      name: { $first: '$name' },
      email: { $first: '$email' },
      contact_no: { $first: '$contact_no' },
      address: { $first: '$address' },
      createdAt: { $first: '$createdAt' },
      gst: { $first: '$gst' },
      images: { $first: '$images' },
      amenities: {
        $push: {
          $cond: [
            { $ne: ['$amenities.amenityDetails', null] }, // Only push if amenityDetails exist
            {
              _id: '$amenities._id',
              status: '$amenities.status',
              isVerified: '$amenities.isVerified',
              bedrockVerified: '$amenities.bedrockVerified',
              localAiVerified: '$amenities.localAiVerified',
              verificationResult: '$amenities.verificationResult',
              imageUrl: '$amenities.imageUrl',
              amenity: '$amenities.amenityDetails',
            },
            '$$REMOVE',
          ],
        },
      },
      spacetypes: {
        $push: {
          $cond: [
            { $ne: ['$spacetypes.spacetypeDetails', null] }, // Only push if spacetypeDetails exist
            {
              _id: '$spacetypes._id',
              status: '$spacetypes.status',
              isVerified: '$spacetypes.isVerified',
              bedrockVerified: '$spacetypes.bedrockVerified',
              localAiVerified: '$spacetypes.localAiVerified',
              verificationResult: '$spacetypes.verificationResult',
              imageUrl: '$spacetypes.imageUrl',
              spacetype: '$spacetypes.spacetypeDetails',
            },
            '$$REMOVE',
          ],
        },
      },
    },
  });

  // 7. Count total documents (before skip/limit)
  const countPipeline = [...pipeline]; // Copy the pipeline up to the group stage
  countPipeline.push({ $count: 'total' });
  const totalResult = await Entity.aggregate(countPipeline);
  const totalAudits = totalResult.length > 0 ? totalResult[0].total : 0;

  // 8. Apply skip and limit for pagination
  pipeline.push({ $skip: skip }, { $limit: limit });

  const allAudits = await Entity.aggregate(pipeline);

  success(res, 200, 'All audits fetched successfully', {
    body: allAudits,
    total: totalAudits,
    page,
    pages: Math.ceil(totalAudits / limit),
  });
});

exports.getAuditById = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;

  const entity = await Entity.findById(entityId)
    .select(
      '_id name email contact_no address status activity_status audit_status gst images amenities spacetypes createdAt updatedAt',
    )
    .populate({
      path: 'amenities.amenity',
      select: 'value',
      match: { _id: { $ne: null } }, // Only populate if amenity exists
    })
    .populate({
      path: 'spacetypes.spacetype',
      select: 'value',
      match: { _id: { $ne: null } }, // Only populate if spacetype exists
    });

  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  // Filter out amenities/spacetypes where population failed (amenity/spacetype is null)
  entity.amenities = entity.amenities.filter((a) => a.amenity !== null);
  entity.spacetypes = entity.spacetypes.filter((s) => s.spacetype !== null);

  success(res, 200, 'Audit fetched successfully', { body: entity });
});

// @desc    Approve an amenity audit for an entity
// @route   PUT /api/admin/audits/amenity/:entityId/:amenityId/approve
// @access  Admin
exports.approveAmenityAudit = asyncErrorHandler(async (req, res) => {
  const { entityId, amenityId } = req.params;

  const entity = await updateNestedAuditStatus(
    entityId,
    'amenities',
    amenityId,
    'Approved',
    '',
    'amenity',
  );

  if (!entity) {
    return error(res, 404, 'Entity or Amenity not found');
  }

  success(res, 200, 'Amenity audit approved successfully', entity);
});

// @desc    Reject an amenity audit for an entity
// @route   PUT /api/admin/audits/amenity/:entityId/:amenityId/reject
// @access  Admin
exports.rejectAmenityAudit = asyncErrorHandler(async (req, res) => {
  const { entityId, amenityId } = req.params;
  const { rejectionReason } = req.body;

  if (!rejectionReason) {
    return error(res, 400, 'Rejection reason is required');
  }

  const entity = await updateNestedAuditStatus(
    entityId,
    'amenities',
    amenityId,
    'Rejected',
    rejectionReason,
    'amenity',
  );

  if (!entity) {
    return error(res, 404, 'Entity or Amenity not found');
  }

  success(res, 200, 'Amenity audit rejected successfully', entity);
});

// @desc    Approve a space type audit for an entity
// @route   PUT /api/admin/audits/spacetype/:entityId/:spacetypeId/approve
// @access  Admin
exports.approveSpaceTypeAudit = asyncErrorHandler(async (req, res) => {
  const { entityId, spacetypeId } = req.params;

  const entity = await updateNestedAuditStatus(
    entityId,
    'spacetypes',
    spacetypeId,
    'Approved',
    '',
    'spacetype',
  );

  if (!entity) {
    return error(res, 404, 'Entity or SpaceType not found');
  }

  success(res, 200, 'SpaceType audit approved successfully', entity);
});

// @desc    Reject a space type audit for an entity
// @route   PUT /api/admin/audits/spacetype/:entityId/:spacetypeId/reject
// @access  Admin
exports.rejectSpaceTypeAudit = asyncErrorHandler(async (req, res) => {
  const { entityId, spacetypeId } = req.params;
  const { rejectionReason } = req.body;

  if (!rejectionReason) {
    return error(res, 400, 'Rejection reason is required');
  }

  const entity = await updateNestedAuditStatus(
    entityId,
    'spacetypes',
    spacetypeId,
    'Rejected',
    rejectionReason,
    'spacetype',
  );

  if (!entity) {
    return error(res, 404, 'Entity or SpaceType not found');
  }

  success(res, 200, 'SpaceType audit rejected successfully', entity);
});

// @desc    Approve GST audit for an entity
// @route   PUT /api/admin/audits/gst/:entityId/approve
// @access  Admin
exports.approveGstAudit = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;

  const entity = await updateGstAuditStatus(entityId, 'Approved');

  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  success(res, 200, 'GST audit approved successfully', entity);
});

// @desc    Reject GST audit for an entity
// @route   PUT /api/admin/audits/gst/:entityId/reject
// @access  Admin
exports.rejectGstAudit = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;
  const { rejectionReason } = req.body;

  if (!rejectionReason) {
    return error(res, 400, 'Rejection reason is required');
  }

  const entity = await updateGstAuditStatus(entityId, 'Rejected', rejectionReason);

  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  success(res, 200, 'GST audit rejected successfully', entity);
});
