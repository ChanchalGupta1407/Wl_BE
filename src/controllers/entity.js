// controllers/restaurantController.js
const Menu = require('../models/Menu');
const MasterData = require('../models/masterData');
const User = require('../models/user');
const Entity = require('../models/entity');
const Plan = require('../models/plan');
const KeyHighlight = require('../models/keyhiglights');
const Table = require('../models/tables');
const Address = require('../models/address');
const ActiveSubscription = require('../models/activeSubscription');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { uploadFileToS3 } = require('../utils/s3Uploader');
const QRCode = require('qrcode');
const Referral = require('../models/referral');
const CreditPoint = require('../models/creditpoint'); // Import CreditPoint model
const ErrorHandler = require('../utils/errorHandler');
const { createAndQueueNotification } = require('../services/notificationService');
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');
const nearbyConfig = require('../config/nearbyConfig');
const {
  getPublicWorkspaceCategories,
  getVenueTierForCategory,
  buildVenueTierFilterForCategory,
  getCategoryForVenueTier,
  isValidWorkspaceCategory,
} = require('../config/workspaceCategoryConfig');
const razorpayService = require('../services/razorpayService');
const referralConfig = require('../config/referral');
const ServiceLocation = require('../models/serviceLocation');
const { isPricingOptionFreeTrial, resolveTrialEndDate } = require('../services/freeTrialOfferService');

const {
  getEntityTimeStatus,
  calculateDistance,
  buildBaseQuery,
} = require('../utils/currentStatus');
const { invokeBedrockImageAnalysis } = require('../services/bedrockService');
const { performAiAudit } = require('../services/aiAuditService');
require('dotenv').config();
const asyncErrorHandler = require('../utils/asyncErrorHandler');

const { success, error } = require('../utils/responseHandler');
const logger = require('../utils/logger');
const { entityCache, invalidateEntityCache, getOrSetCache } = require('../utils/cache');

const { checkRole, validateRequiredFields, geocodeAddress } = require('../utils/validationHelpers');
const { checkAndMarkOnboardingComplete } = require('../helper/onboardingHelper');
const { validatePhoneNumber, formatPhoneNumber } = require('../helper/helperFunctions');
const { encryptWifi } = require('../utils/wifiCrypto');
const isEncryptedWifi = (val) => {
  if (!val) return false;
  const parts = val.split(':');
  return parts.length === 2 && parts[0].length === 32;
};

// Use configurable default location from nearbyConfig
const DEFAULT_LOCATION = nearbyConfig.DEFAULT_LOCATION;

// Get all entities
exports.getAllEntitiesForAdmin = asyncErrorHandler(async function (req, res) {
  if (!checkRole(req.user.role, ['admin'])) {
    return error(res, 403, 'Access denied. Admin privileges required.');
  }
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const skip = (page - 1) * limit;

  const {
    fromDate,
    toDate,
    entity_name,
    status,
    activity_status,
    audit_status,
    sortBy,
    sortOrder,
    includeDeleted,
    onlyDeleted,
  } = req.query;
  const query = {};

  // Exclude soft-deleted entities by default, unless includeDeleted or onlyDeleted is true
  if (onlyDeleted === 'true') {
    query.isDeleted = true;
  } else if (includeDeleted !== 'true') {
    query.isDeleted = { $ne: true };
  }

  const options =
    includeDeleted === 'true' || onlyDeleted === 'true' ? { _includeDeleted: true } : {};

  if (fromDate && toDate) {
    query.createdAt = { $gte: new Date(fromDate), $lte: new Date(toDate) };
  } else if (fromDate) {
    query.createdAt = { $gte: new Date(fromDate) };
  } else if (toDate) {
    query.createdAt = { $lte: new Date(toDate) };
  }

  if (entity_name) query.name = { $regex: entity_name, $options: 'i' };
  if (status) {
    const operationalStatuses = ['Open', 'Closed'];
    const auditStatuses = ['Pending', 'Approved', 'Rejected', 'Accepted'];

    if (operationalStatuses.includes(status)) {
      query.status = status;
    } else if (auditStatuses.includes(status)) {
      query.audit_status = status;
    }
  }
  if (activity_status) query.activity_status = activity_status;
  if (audit_status) query.audit_status = audit_status;

  // Sorting logic
  let sort = { createdAt: -1 }; // Default sort: newest first
  if (sortBy) {
    const order = sortOrder === 'asc' ? 1 : -1;
    sort = { [sortBy]: order };
  }

  const [entities, total] = await Promise.all([
    Entity.find(query, null, options)
      .populate('amenities.amenity')
      .populate('spacetypes.spacetype')
      .populate('owner', 'name email')
      .populate('referredBy', 'name email')
      .populate({
        path: 'tables',
        select: 'table_no occupancy available_seats isAvailable',
      })
      .populate({
        path: 'feedback',
        select: 'feedbackText ratings createdAt',
        populate: {
          path: 'userId',
          select: 'name email',
        },
        options: { sort: { createdAt: -1 } },
      })
      .skip(skip)
      .limit(limit)
      .sort(sort)
      .lean(),
    Entity.countDocuments(query).setOptions(options),
  ]);

  const totalPages = Math.ceil(total / limit);

  success(res, 200, 'All entities fetched successfully', {
    data: entities,
    pagination: {
      total,
      totalPages,
      currentPage: page,
      itemsPerPage: parseInt(limit),
    },
  });
});
const formatHighlight = (highlight, isCustom = true) => ({
  _id: highlight._id,
  id: highlight._id,
  name: highlight.name || highlight.label,
  label: highlight.label || highlight.name,
  icon: highlight.icon || 'Star',
  color: highlight.color || '#000000',
  image: highlight.image || null,
  isCustom,
});

// Admin Entity Management
exports.addEntity = asyncErrorHandler(async function (req, res) {
  const { role, user_id } = req.user;
  const {
    name,
    email,
    address,
    contact_no,
    opening_time,
    closing_time,
    status,
    amenities,
    spacetypes,
    tables,
    bookings,
    customers,
    images,
    referredBy,
    keyHighlights,
    mockReview,
    currentStatus,
    weeklyAvailability,
    location,
    termsAccepted,
    wifi,
  } = req.body;

  if (role === 'referral_partner') {
    const existingEntity = await Entity.findOne({ email });
    if (existingEntity) {
      return error(res, 400, 'An entity with this email already exists');
    }
  }

  // const validationError = validateRequiredFields(req.body, ['name', 'email', 'address']);
  // if (validationError) {
  //   return error(res, 400, validationError);
  // }

  // if any table has <= 2 seats
  let allowIndividualBooking = false;
  if (tables && tables.length > 0) {
    const populatedTables = await Table.find({ _id: { $in: tables } });
    allowIndividualBooking = populatedTables.some((t) => t.seats <= 2);
  }

  if (!termsAccepted) {
    return error(res, 400, 'You must accept the Terms and Conditions');
  }

  let formattedContactNo = contact_no;
  if (contact_no) {
    if (!validatePhoneNumber(contact_no)) {
      return error(
        res,
        400,
        'Invalid contact number format. Please enter a valid 10-digit number or with country code.',
      );
    }
    formattedContactNo = formatPhoneNumber(contact_no);
  }

  const newEntity = new Entity({
    name,
    email,
    address,
    contact_no: formattedContactNo,
    date: new Date(),
    opening_time,
    closing_time,
    status,
    amenities,
    spacetypes,
    tables,
    bookings,
    customers,
    images,
    referredBy,
    weeklyAvailability: weeklyAvailability || [],
    keyHighlights: keyHighlights || [],
    mockReview: mockReview || { rating: 0, totalReviews: 0, reviews: [] },
    currentStatus: currentStatus || 'Closed',
    termsAccepted: true,
    termsAcceptedAt: new Date(),
    allowIndividualBooking,
    wifi:
      wifi?.ssid || wifi?.password
        ? {
            ssid: wifi.ssid || '',
            password: wifi.password ? encryptWifi(wifi.password) : '',
          }
        : undefined,
  });

  if (role === 'referral_partner') {
    newEntity.referredBy = user_id;
  } else if (role === 'entity_manager') {
    newEntity.owner = user_id;
  } else {
    return error(res, 403, 'Unauthorized access. Role not supported.');
  }

  // location handling
  if (location && location.lat !== undefined && location.lng !== undefined) {
    newEntity.location = {
      type: 'Point',
      coordinates: [location.lng, location.lat],
    };
  } else {
    // Try to geocode from address
    const geo = await geocodeAddress(address);
    if (geo && geo.lat !== undefined && geo.lng !== undefined) {
      newEntity.location = {
        type: 'Point',
        coordinates: [geo.lng, geo.lat],
      };
    } else {
      // Use default location from config to avoid 2dsphere index error
      // Entity will appear at default location but can be filtered out if needed
      logger.warn('Could not determine location for entity: %s. Using default location.', name);
      newEntity.location = {
        type: 'Point',
        coordinates: [DEFAULT_LOCATION.lng, DEFAULT_LOCATION.lat],
      };
    }
  }

  await newEntity.save();

  // Notify entity owner about submission
  if (newEntity.owner) {
    await createAndQueueNotification(
      newEntity.owner,
      NOTIFICATION_TYPES.GENERAL,
      'entity_submitted',
      { entityName: newEntity.name },
      `Your Entity "${newEntity.name}" Submitted for Review`,
      `Your entity "${newEntity.name}" has been successfully submitted and is awaiting review.`,
      { entityId: newEntity._id.toString(), url: '/entity-manager' },
    );
  }

  // Notify administrators about a new entity awaiting approval
  // This assumes a mechanism to find administrators, e.g., by role
  const admins = await User.find({ role: 'admin' }); // Assuming 'admin' role
  for (const admin of admins) {
    await createAndQueueNotification(
      admin._id,
      NOTIFICATION_TYPES.GENERAL,
      'new_entity_for_approval',
      { entityName: newEntity.name },
      `New Entity "${newEntity.name}" Awaiting Approval`,
      `A new entity "${newEntity.name}" has been submitted and requires your approval.`,
      { entityId: newEntity._id.toString(), url: '/entity-manager' },
    );
  }

  success(res, 201, 'Entity added successfully', { data: newEntity });
});

const timeToMinutesExpr = (timeStrExpr) => ({
  $add: [
    {
      $multiply: [{ $toInt: { $arrayElemAt: [{ $split: [timeStrExpr, ':'] }, 0] } }, 60],
    },
    { $toInt: { $arrayElemAt: [{ $split: [timeStrExpr, ':'] }, 1] } },
  ],
});

exports.getWorkspaceCategories = asyncErrorHandler(async function (_req, res) {
  return success(res, 200, 'Workspace categories fetched successfully', {
    categories: getPublicWorkspaceCategories(),
  });
});

exports.getEntity = asyncErrorHandler(async function (req, res) {
  try {
    const page = parseInt(req.body.page) || 1;
    const limit = parseInt(req.body.limit) || 10;
    const skip = (page - 1) * limit;

    // Build a normalized cache key for stampede-proof caching.
    // When nearby=true, the DB query uses $near with lat/lng, so different cities
    // MUST get separate cache entries. We bucket coords to 1 decimal (~11km grid)
    // so users within ~11km share the same cache while distant cities stay separate.
    // When nearby=false, lat/lng don't affect the DB query so they're excluded entirely.
    const {
      search: _search,
      amenities: _amenities,
      spacetypes: _spacetypes,
      spaceType: _spaceType,
      openNow: _openNow,
      priceRange: _priceRange,
      selectedDate: _selDate,
      selectedFrom: _selFrom,
      selectedTo: _selTo,
      nearby: _nearby,
      lat: _lat,
      lng: _lng,
      city: _city,
      workspaceCategory: _workspaceCategory,
    } = req.body;
    const amenitiesSorted = Array.isArray(_amenities)
      ? [..._amenities].sort().join(',')
      : typeof _amenities === 'string'
        ? _amenities
        : '';
    const spacetypesSorted = Array.isArray(_spacetypes)
      ? [..._spacetypes].sort().join(',')
      : typeof _spacetypes === 'string'
        ? _spacetypes
        : '';

    // Bucket location to ~11km grid cells (1 decimal place) for nearby searches
    const isNearby = _nearby === true || _nearby === 'true';
    const locBucket =
      isNearby && _lat != null && _lng != null
        ? `_loc${parseFloat(_lat).toFixed(1)},${parseFloat(_lng).toFixed(1)}`
        : '';

    const cacheKey =
      `es_p${page}_l${limit}` +
      `_s${_search || ''}` +
      `_a${amenitiesSorted}` +
      `_st${spacetypesSorted}${_spaceType ? ',' + _spaceType : ''}` +
      `_on${_openNow ? 1 : 0}` +
      `_pr${_priceRange || ''}` +
      `_sd${_selDate || ''}_sf${_selFrom || ''}_sto${_selTo || ''}` +
      `_cty${_city || ''}` +
      `_wc${_workspaceCategory || ''}` +
      `_nb${isNearby ? 1 : 0}${locBucket}`;

    const responseData = await getOrSetCache(entityCache, cacheKey, 60, async () => {
      // Get location params from body (preferred) or query (fallback)
      const lat = req.body.lat ?? req.query.lat;
      const lng = req.body.lng ?? req.query.lng;
      const maxDistance = parseFloat(
        req.body.maxDistance ?? req.query.maxDistance ?? nearbyConfig.DEFAULT_NEARBY_RADIUS_KM,
      );
      const nearby = req.body.nearby === true || req.body.nearby === 'true';

      // Only apply location filtering if nearby is explicitly requested AND valid coordinates provided
      const hasValidCoordinates =
        lat !== undefined &&
        lng !== undefined &&
        lat !== null &&
        lng !== null &&
        !isNaN(parseFloat(lat)) &&
        !isNaN(parseFloat(lng));

      const applyLocationFilter = nearby && hasValidCoordinates;

      const {
        fromDate,
        toDate,
        entity_name,
        status,
        activity_status,
        audit_status,
        opening_time,
        closing_time,
        search,
        amenities: amenitiesParam,
        spacetypes: spacetypesParam,
        spaceType,
        openNow,
        priceRange,
        selectedDate,
        selectedFrom,
        selectedTo,
        city,
        workspaceCategory,
      } = req.body;

      const amenities =
        amenitiesParam && typeof amenitiesParam === 'string'
          ? amenitiesParam.split(',').filter(Boolean)
          : Array.isArray(amenitiesParam)
            ? amenitiesParam
            : [];

      let spacetypes =
        spacetypesParam && typeof spacetypesParam === 'string'
          ? spacetypesParam.split(',').filter(Boolean)
          : Array.isArray(spacetypesParam)
            ? spacetypesParam
            : [];

      if (spaceType && !spacetypes.includes(spaceType)) {
        spacetypes.push(spaceType);
      }

      const query = { isDeleted: { $ne: true } }; // Exclude soft-deleted entities by default
      query.audit_status = 'Approved'; // Exclude pending and rejected entities from public view by default

      if (workspaceCategory && isValidWorkspaceCategory(workspaceCategory)) {
        const tierFilter = buildVenueTierFilterForCategory(workspaceCategory);
        if (tierFilter) {
          query.$and = query.$and || [];
          query.$and.push(tierFilter);
        }
      }

      if (fromDate || toDate) {
        query.createdAt = {};
        if (fromDate) query.createdAt.$gte = new Date(fromDate);
        if (toDate) query.createdAt.$lte = new Date(toDate);
      }

      // NOTE: These filters use top-level opening_time/closing_time which can conflict with weeklyAvailability
      // The openNow filter already handles time-based filtering correctly using weeklyAvailability
      // if (opening_time) query.opening_time = { $lte: opening_time };
      // if (closing_time) query.closing_time = { $gte: closing_time };

      const orConditions = [];

      if (search) {
        // Find matching addresses first (cached to prevent repeated heavy regex scans)
        const addressSearchCacheKey = `addr_search_${search}`;
        const addressIds = await getOrSetCache(
          entityCache,
          addressSearchCacheKey,
          3600,
          async () => {
            const matchingAddresses = await Address.find({
              $or: [
                { street: { $regex: search, $options: 'i' } },
                { city: { $regex: search, $options: 'i' } },
                { state: { $regex: search, $options: 'i' } },
                { country: { $regex: search, $options: 'i' } },
                { pincode: { $regex: search, $options: 'i' } },
                { formattedAddress: { $regex: search, $options: 'i' } },
              ],
            }).select('_id');
            return matchingAddresses.map((addr) => addr._id);
          },
        );

        orConditions.push(
          { name: { $regex: search, $options: 'i' } },
          { email: { $regex: search, $options: 'i' } },
          { address: { $in: addressIds } },
        );
      }

      // Fetch active service locations to ensure we only serve data from active cities
      const activeLocationsCacheKey = 'active_service_locations_cities';
      const activeCities = await getOrSetCache(
        entityCache,
        activeLocationsCacheKey,
        3600,
        async () => {
          const locations = await ServiceLocation.find({ isActive: true }).select('city');
          return locations.map((loc) => loc.city.toLowerCase());
        },
      );

      if (city) {
        if (activeCities.includes(city.toLowerCase())) {
          const addressCityCacheKey = `addr_city_${city}`;
          const cityAddressIds = await getOrSetCache(
            entityCache,
            addressCityCacheKey,
            3600,
            async () => {
              const matchingAddresses = await Address.find({
                city: { $regex: new RegExp(`^${city}$`, 'i') },
              }).select('_id');
              return matchingAddresses.map((addr) => addr._id);
            },
          );
          // If query.address is already an $in query, we just use $and to be safe.
          query.$and = query.$and || [];
          query.$and.push({ address: { $in: cityAddressIds } });
        } else {
          // Requested city is not active, return no results
          query.$and = query.$and || [];
          query.$and.push({ _id: null }); // Impossible condition
        }
      } else {
        // If no specific city is requested, restrict to entities from ALL active cities
        const activeAddressesCacheKey = 'addr_active_cities_all';
        const activeAddressIds = await getOrSetCache(
          entityCache,
          activeAddressesCacheKey,
          3600,
          async () => {
            const cityRegexes = activeCities.map((c) => new RegExp(`^${c}$`, 'i'));
            const matchingAddresses = await Address.find({ city: { $in: cityRegexes } }).select(
              '_id',
            );
            return matchingAddresses.map((addr) => addr._id);
          },
        );
        query.$and = query.$and || [];
        query.$and.push({ address: { $in: activeAddressIds } });
      }

      if (entity_name) {
        orConditions.push({ name: { $regex: entity_name, $options: 'i' } });
      }

      // Corrected status filtering logic
      if (status) {
        const operationalStatuses = ['Open', 'Closed'];
        const auditStatuses = ['Pending', 'Approved', 'Rejected', 'Accepted'];

        if (operationalStatuses.includes(status)) {
          // NOTE: Top-level status field can conflict with weeklyAvailability per-day status
          // The openNow filter correctly checks weeklyAvailability.{day}.status
          // query.status = status; // Disabled to avoid conflict
        } else if (auditStatuses.includes(status)) {
          query.audit_status = status;
        }
      }
      if (activity_status) query.activity_status = activity_status;
      if (audit_status) query.audit_status = audit_status;

      if (selectedDate && selectedFrom && selectedTo) {
        const [yyyy, mm, dd] = selectedDate.split('-').map(Number);
        const dateObj = new Date(yyyy, mm - 1, dd);

        const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        const selectedDay = days[dateObj.getDay()];

        const selectedFromMinutes =
          parseInt(selectedFrom.split(':')[0]) * 60 + parseInt(selectedFrom.split(':')[1]);

        const selectedToMinutes =
          parseInt(selectedTo.split(':')[0]) * 60 + parseInt(selectedTo.split(':')[1]);

        query.$and = query.$and || [];

        query.$and.push({
          $expr: {
            $let: {
              vars: {
                daySchedule: {
                  $ifNull: [
                    {
                      $getField: {
                        field: selectedDay,
                        input: { $ifNull: ['$weeklyAvailability', {}] },
                      },
                    },
                    {},
                  ],
                },
              },
              in: {
                $and: [
                  //  closed day reject
                  {
                    $ne: [
                      {
                        $ifNull: [
                          { $getField: { field: 'status', input: '$$daySchedule' } },
                          'Closed',
                        ],
                      },
                      'Closed',
                    ],
                  },

                  //  from time inside cafe hours
                  {
                    $lte: [
                      timeToMinutesExpr({
                        $ifNull: [
                          { $getField: { field: 'open', input: '$$daySchedule' } },
                          '$opening_time',
                        ],
                      }),
                      selectedFromMinutes,
                    ],
                  },

                  //  to time inside cafe hours
                  {
                    $gte: [
                      timeToMinutesExpr({
                        $ifNull: [
                          { $getField: { field: 'close', input: '$$daySchedule' } },
                          '$closing_time',
                        ],
                      }),
                      selectedToMinutes,
                    ],
                  },
                ],
              },
            },
          },
        });
      }

      if (openNow) {
        const currentTime = new Date();
        // Convert to IST (UTC+5:30) for accurate comparison with entity local times
        const istOffset = 5.5 * 60 * 60 * 1000;
        const istTime = new Date(currentTime.getTime() + istOffset);

        const currentHour = istTime.getUTCHours();
        const currentMinute = istTime.getUTCMinutes();
        const currentTimeInMinutes = currentHour * 60 + currentMinute;

        const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        const currentDay = days[istTime.getUTCDay()];

        query.$and = query.$and || [];

        query.$and.push({
          $expr: {
            $let: {
              vars: {
                daySchedule: {
                  $ifNull: [
                    {
                      $getField: {
                        field: currentDay,
                        input: { $ifNull: ['$weeklyAvailability', {}] },
                      },
                    },
                    {},
                  ],
                },
              },
              in: {
                $and: [
                  {
                    $ne: [
                      {
                        $ifNull: [
                          { $getField: { field: 'status', input: '$$daySchedule' } },
                          'Closed',
                        ],
                      },
                      'Closed',
                    ],
                  },
                  {
                    $let: {
                      vars: {
                        shiftsArr: {
                          $cond: {
                            if: {
                              $and: [
                                { $isArray: { $getField: { field: 'shifts', input: '$$daySchedule' } } },
                                { $gt: [{ $size: { $ifNull: [{ $getField: { field: 'shifts', input: '$$daySchedule' } }, []] } }, 0] },
                              ],
                            },
                            then: { $getField: { field: 'shifts', input: '$$daySchedule' } },
                            else: {
                              $cond: {
                                if: {
                                  $and: [
                                    { $ne: [{ $type: { $ifNull: [{ $getField: { field: 'open', input: '$$daySchedule' } }, '$opening_time'] } }, 'missing'] },
                                    { $ne: [{ $type: { $ifNull: [{ $getField: { field: 'close', input: '$$daySchedule' } }, '$closing_time'] } }, 'missing'] }
                                  ]
                                },
                                then: [
                                  {
                                    open: { $ifNull: [{ $getField: { field: 'open', input: '$$daySchedule' } }, '$opening_time'] },
                                    close: { $ifNull: [{ $getField: { field: 'close', input: '$$daySchedule' } }, '$closing_time'] },
                                  },
                                ],
                                else: [],
                              },
                            },
                          },
                        },
                      },
                      in: {
                        $anyElementTrue: {
                          $map: {
                            input: '$$shiftsArr',
                            as: 'shift',
                            in: {
                              $let: {
                                vars: {
                                  openMin: timeToMinutesExpr({ $ifNull: ['$$shift.open', '00:00'] }),
                                  closeMin: timeToMinutesExpr({ $ifNull: ['$$shift.close', '23:59'] }),
                                },
                                in: {
                                  $cond: {
                                    if: { $lt: ['$$closeMin', '$$openMin'] },
                                    then: {
                                      $or: [
                                        { $gte: [currentTimeInMinutes, '$$openMin'] },
                                        { $lte: [currentTimeInMinutes, '$$closeMin'] },
                                      ],
                                    },
                                    else: {
                                      $and: [
                                        { $gte: [currentTimeInMinutes, '$$openMin'] },
                                        { $lte: [currentTimeInMinutes, '$$closeMin'] },
                                      ],
                                    },
                                  },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                ],
              },
            },
          },
        });
      }

      if (priceRange) {
        // Assuming pricePerHour field exists in Entity model
        switch (priceRange) {
          case 'under15':
            query.pricePerHour = { $lt: 1500 };
            break;
          case '15to25':
            query.pricePerHour = { $gte: 1500, $lte: 2500 };
            break;
          case 'over25':
            query.pricePerHour = { $gt: 2500 };
            break;
        }
      }

      // Fetch amenity and spacetype IDs from MasterData via Cache
      let amenityObjectIds = [];
      if (amenities.length > 0) {
        const allMasterAmenities = await getOrSetCache(
          entityCache,
          'masterdata_amenities',
          86400,
          async () => {
            return MasterData.find({ type: { $in: ['amenity', 'Amenity'] } })
              .select('_id value')
              .lean();
          },
        );
        amenityObjectIds = allMasterAmenities
          .filter((ma) => amenities.includes(ma.value))
          .map((ma) => ma._id);

        if (amenityObjectIds.length > 0) {
          query['amenities.amenity'] = { $all: amenityObjectIds };
        }
      }

      let spacetypeObjectIds = [];
      if (spacetypes.length > 0) {
        const allMasterSpacetypes = await getOrSetCache(
          entityCache,
          'masterdata_spacetypes',
          86400,
          async () => {
            return MasterData.find({ type: { $in: ['spacetype', 'SpaceType'] } })
              .select('_id value')
              .lean();
          },
        );
        spacetypeObjectIds = allMasterSpacetypes
          .filter((ms) => spacetypes.includes(ms.value))
          .map((ms) => ms._id);

        if (spacetypeObjectIds.length > 0) {
          query['spacetypes.spacetype'] = { $all: spacetypeObjectIds };
        }
      }

      if (orConditions.length > 0) {
        // Combine orConditions with the main query using $and if necessary
        if (Object.keys(query).length > 1 || (Object.keys(query).length === 1 && !query.$or)) {
          query.$and = [...(query.$and || []), { $or: orConditions }];
        } else {
          query.$or = orConditions;
        }
      }

      // Prepare countQuery with base filters before adding location specific operators
      const countQuery = { ...query };

      // Apply location filter if nearby is enabled and we have valid coordinates
      if (applyLocationFilter) {
        // 1. Main Query uses $near (for sorting). 
        // Note: MongoDB does not allow $near with $expr (which is used by openNow).
        // Fallback to $geoWithin if openNow is true.
        const useNear = !openNow;
        const locationQuery = buildBaseQuery(parseFloat(lng), parseFloat(lat), maxDistance, useNear);
        // Merge location query with existing filters
        Object.assign(query, locationQuery);

        // 2. Count Query uses $geoWithin (no sorting, supported by countDocuments)
        const locationCountQuery = buildBaseQuery(
          parseFloat(lng),
          parseFloat(lat),
          maxDistance,
          false, // useNear = false -> uses $geoWithin
        );
        Object.assign(countQuery, locationCountQuery);
      }

      const currentDateTime = new Date();

      const [entities, total] = await Promise.all([
        Entity.find(query)
          .populate({
            path: 'amenities.amenity',
            select: '_id type value description icon isActive createdAt',
          })
          .populate({
            path: 'spacetypes.spacetype',
            select: '_id type value description icon isActive createdAt',
          })
          .populate({
            path: 'tables',
            select: '_id table_no occupancy available_seats isAvailable entity',
            match: { isAvailable: { $ne: false } }, // Allow tables where isAvailable is not explicitly false
          })
          .populate({
            path: 'address',
            select: 'formattedAddress street city state country pincode',
          })
          .populate({
            path: 'location',
            select: 'type coordinates',
          })
          .populate({
            path: 'feedback',
            select: 'feedbackText ratings createdAt',
            populate: {
              path: 'userId',
              select: 'name email profileImage',
            },
            options: { sort: { createdAt: -1 }, limit: 3 },
          })
          .populate({
            path: 'bookings',
            select: 'starts_at ends_at table_no booking_status',
            match: {
              starts_at: { $lte: currentDateTime },
              ends_at: { $gte: currentDateTime },
              booking_status: { $nin: ['CANCELLED', 'COMPLETED', 'REJECTED'] },
            },
          })
          .select(
            'name email address location opening_time closing_time status amenities spacetypes tables images optimizedImages weeklyAvailability keyHighlights mockReview pricePerHour bookings venueTier audit_status',
          )
          .sort(applyLocationFilter && !openNow ? {} : { createdAt: -1 }) // Disable sort if using $near to avoid conflict
          .skip(skip)
          .limit(limit)
          .lean(),
        Entity.countDocuments(countQuery),
      ]);

      // --- Batch table fetch (audit fix #3: eliminates N+1 queries) ---
      const entityIds = entities.map((e) => e._id);
      const allTables = await Table.find({ entity: { $in: entityIds } })
        .select('entity table_no occupancy isAvailable')
        .lean();
      const tablesByEntity = new Map();
      allTables.forEach((t) => {
        const key = t.entity.toString();
        if (!tablesByEntity.has(key)) tablesByEntity.set(key, []);
        tablesByEntity.get(key).push(t);
      });

      // Calculate dynamic available seats
      const processedEntitiesRaw = await Promise.all(
        entities.map(async (entity) => {
          try {
            // Fix: entity is already a plain object because of .lean(), so .toObject() is not needed and throws an error.
            // We create a shallow copy to avoid mutating the original if needed, though .lean() objects are mutable.
            const entityObj = { ...entity };

            let bookedTableIds = new Set();
            if (entity.bookings && Array.isArray(entity.bookings)) {
              entity.bookings.forEach((b) => {
                if (
                  b.booking_status === 'CANCELLED' ||
                  b.booking_status === 'COMPLETED' ||
                  b.booking_status === 'REJECTED'
                )
                  return;

                if (currentDateTime >= b.starts_at && currentDateTime <= b.ends_at) {
                  if (b.table_no && Array.isArray(b.table_no)) {
                    b.table_no.forEach((id) => bookedTableIds.add(id.toString()));
                  } else if (b.table_no) {
                    bookedTableIds.add(b.table_no.toString());
                  }
                }
              });
            }

            // Use pre-fetched tables instead of individual query (was N+1)
            const allTablesForEntity = tablesByEntity.get(entityObj._id.toString()) || [];

            let dynamicAvailableSeats = 0;
            let totalSeats = 0;

            if (Array.isArray(allTablesForEntity)) {
              allTablesForEntity.forEach((table) => {
                const occupancy = table.occupancy || 0;
                totalSeats += occupancy;

                if (table.isAvailable && !bookedTableIds.has(table._id.toString())) {
                  dynamicAvailableSeats += occupancy;
                }
              });
            }

            entityObj.totalSeats = totalSeats;
            entityObj.totalAvailableSeats = dynamicAvailableSeats;
            entityObj.available_seats = dynamicAvailableSeats;

            // Strip massive AI audit text from the list view payload
            if (entityObj.amenities) {
              entityObj.amenities.forEach((a) => delete a.verificationResult);
            }
            if (entityObj.spacetypes) {
              entityObj.spacetypes.forEach((s) => delete s.verificationResult);
            }

            // Remove bookings from response to reduce payload size if not needed
            delete entityObj.bookings;

            return entityObj;
          } catch (err) {
            logger.error('Error processing entity %s: %O', entity._id, err);
            return null;
          }
        }),
      );

      const processedEntities = processedEntitiesRaw.filter(Boolean); // Filter out any entities that failed processing

      const formattedEntities = processedEntities.map((entity) => {
        // Changed from entities.map to processedEntities.map
        const currentStatus = getEntityTimeStatus(entity);

        //  Distance Calculation Added
        let distance = null;
        if (
          entity.location &&
          entity.location.coordinates &&
          entity.location.coordinates.length === 2 &&
          lat &&
          lng
        ) {
          const [entityLng, entityLat] = entity.location.coordinates;
          distance = calculateDistance(
            parseFloat(entityLat),
            parseFloat(entityLng),
            parseFloat(lat),
            parseFloat(lng),
            true,
          );
        }
        //Prepare feedback & mockReview calculation
        const feedbacks = Array.isArray(entity.feedback) ? entity.feedback : [];

        // Calculate rating from feedback
        let totalRating = 0;
        let ratingCount = 0;

        feedbacks.forEach((feedback) => {
          if (feedback.ratings && typeof feedback.ratings === 'object') {
            const ratingValues = Object.values(feedback.ratings).filter(
              (v) => typeof v === 'number' && v > 0,
            );
            if (ratingValues.length > 0) {
              const avgRating = ratingValues.reduce((a, b) => a + b, 0) / ratingValues.length;
              totalRating += avgRating;
              ratingCount++;
            }
          }
        });

        const averageRating = ratingCount > 0 ? totalRating / ratingCount : 0;

        const mockReview = {
          totalReviews: feedbacks.length,
          rating: parseFloat(averageRating.toFixed(2)), // Round to 2 decimal places
          reviews: feedbacks.map((f) => ({
            user: f.userId
              ? { _id: f.userId._id, name: f.userId.name, profileImage: f.userId.profileImage }
              : null,
            feedbackText: f.feedbackText,
            ratings: f.ratings,
            createdAt: f.createdAt,
          })),
        };

        // Extract labeled lat/lng from GeoJSON coordinates [lng, lat]
        const entityLat = entity.location?.coordinates?.[1] ?? null;
        const entityLng = entity.location?.coordinates?.[0] ?? null;

        const resolvedVenueTier = entity.venueTier || 'standard';
        const categoryMeta = getCategoryForVenueTier(resolvedVenueTier);

        return {
          location: entity.location,
          latitude: entityLat,
          longitude: entityLng,
          _id: entity._id,
          name: entity.name,
          venueTier: resolvedVenueTier,
          workspaceCategory: categoryMeta.id,
          workspaceCategoryLabel: categoryMeta.label,
          address: entity.address || { _id: null, street: '', city: '', state: '', country: '' },
          email: entity.email,
          contact_no: entity.contact_no,
          status: entity.status, // Removed || 'Closed'
          audit_status: entity.audit_status, // Added audit_status
          // tables: omitted for list view payload
          images: (entity.images || []).slice(0, 1),
          optimizedImages: (entity.optimizedImages || []).slice(0, 1),
          amenities: (entity.amenities || []).map((a, index) => {
            if (index < 3) {
              return {
                amenity: a.amenity
                  ? {
                      _id: a.amenity._id,
                      type: a.amenity.type,
                      value: a.amenity.value,
                      description: a.amenity.description,
                      icon: a.amenity.icon,
                      isActive: a.amenity.isActive,
                    }
                  : null,
                status: a.status || 'Pending',
                isVerified: a.isVerified || false,
                imageUrl: a.imageUrl || null,
                _id: a._id,
              };
            }
            return { _id: a._id }; // minimal placeholder for "+X more" calculation
          }),
          // spacetypes: omitted for list view payload
          // weeklyAvailability: omitted for list view payload
          keyHighlights: entity.keyHighlights || [],
          mockReview: mockReview, // Now contains correct calculated rating
          verification: entity.verification || {
            isVerified: false,
            verificationResult: null,
            uploadedAt: null,
          },
          allowEventHosting: entity.allowEventHosting !== false,
          currentStatus: currentStatus,
          isOpenNow: currentStatus === 'Open',
          distance: distance,
          pricePerHour: entity.pricePerHour || 0,
          // feedback: omitted for list view payload
          totalSeats: entity.totalSeats,
          totalAvailableSeats: entity.totalAvailableSeats,
          available_seats: entity.available_seats,
        };
      });

      if (applyLocationFilter && openNow) {
        formattedEntities.sort((a, b) => {
          if (a.distance === null) return 1;
          if (b.distance === null) return -1;
          return a.distance - b.distance;
        });
      }

      const totalPages = Math.ceil(total / limit);

      return {
        data: formattedEntities,
        pagination: {
          total,
          totalPages,
          currentPage: page,
          itemsPerPage: limit,
          hasNextPage: page < totalPages,
          hasPreviousPage: page > 1,
        },
      };
    });

    return success(res, 200, 'Entities fetched successfully', responseData);
  } catch (err) {
    logger.error('Error in getEntity: %O', err);
    return error(res, 500, 'Failed to fetch entities. Please try again later.');
  }
});

exports.getEntityById = asyncErrorHandler(async function (req, res) {
  const { entityId } = req.params;
  if (!entityId || !mongoose.Types.ObjectId.isValid(entityId)) {
    return error(res, 400, 'Valid Entity ID is required');
  }

  const cacheKey = `entity_v3_${entityId}`;

  const { entity, allTablesForEntity, adminHighlights } = await getOrSetCache(
    entityCache,
    cacheKey,
    3600,
    async () => {
      // First get the entity with basic info
      const entityData = await Entity.findById(entityId)
        .populate('amenities.amenity', '_id type value description icon isActive createdAt')
        .populate('spacetypes.spacetype', '_id type value description icon isActive createdAt')
        .populate({
          path: 'feedback',
          populate: [
            {
              path: 'userId',
              select: 'name email profileImage',
            },
            {
              path: 'replies',
              populate: {
                path: 'userId',
                select: 'name email profileImage role',
              },
            },
          ],
          select: 'feedbackText ratings userId bookingId createdAt replies',
          options: { sort: { createdAt: -1 } },
        })
        .populate('address')
        .populate({
          path: 'bookings',
          select: 'starts_at ends_at table_no booking_status',
        })
        .populate('owner')
        .populate({
          path: 'tables',
          select: 'table_no occupancy isAvailable',
        })
        .select('+pricePerHour +wifi')
        .lean();

      if (!entityData) throw new Error('Entity not found');

      const tables = await Table.find({ entity: entityId })
        .select('table_no occupancy isAvailable')
        .lean();

      const highlights = await KeyHighlight.find({
        entityId,
        referenceId: { $ne: null },
      })
        .populate('referenceId', '_id name icon')
        .lean();

      return { entity: entityData, allTablesForEntity: tables, adminHighlights: highlights };
    },
  ).catch((err) => {
    if (err.message === 'Entity not found') return { error: 404 };
    throw err;
  });

  if (entity === undefined && allTablesForEntity === undefined) {
    return error(res, 404, 'Entity not found');
  }

  // Seat calculation
  let totalAvailableSeats = 0;
  let totalSeats = 0;
  const tables = [];

  // Calculate dynamic available seats
  const currentDateTime = new Date();
  let bookedTableIds = new Set();

  if (entity.bookings && Array.isArray(entity.bookings)) {
    entity.bookings.forEach((b) => {
      if (
        b.booking_status === 'CANCELLED' ||
        b.booking_status === 'COMPLETED' ||
        b.booking_status === 'REJECTED'
      )
        return;

      if (currentDateTime >= new Date(b.starts_at) && currentDateTime <= new Date(b.ends_at)) {
        if (b.table_no && Array.isArray(b.table_no)) {
          b.table_no.forEach((id) => bookedTableIds.add(id.toString()));
        } else if (b.table_no) {
          bookedTableIds.add(b.table_no.toString());
        }
      }
    });
  }

  if (Array.isArray(allTablesForEntity)) {
    allTablesForEntity.forEach((table) => {
      const occupancy = table.occupancy || 0;
      totalSeats += occupancy; // sum of all seats

      // Check if table is available AND not currently booked
      if (table.isAvailable && !bookedTableIds.has(table._id.toString())) {
        totalAvailableSeats += occupancy;
      }

      tables.push({
        _id: table._id,
        table_no: table.table_no,
        occupancy,
        isAvailable: table.isAvailable,
        isBookedNow: bookedTableIds.has(table._id.toString()),
      });
    });
  }

  const keyHighlights = [
    ...(entity.keyHighlights || []).filter((h) => h.isCustom).map((h) => formatHighlight(h, true)),

    ...adminHighlights
      .filter((h) => h.referenceId)
      .map((h) => ({
        _id: h.referenceId._id,
        id: h.referenceId._id,
        name: h.referenceId.name,
        label: h.referenceId.name,
        icon: h.referenceId.icon,
        color: '#000000',
        isCustom: false,
      })),
  ];

  // Rating calculation
  const feedbacks = Array.isArray(entity.feedback) ? entity.feedback : [];
  let totalRating = 0;
  let ratingCount = 0;

  feedbacks.forEach((f) => {
    if (f.ratings && typeof f.ratings === 'object') {
      const values = Object.values(f.ratings).filter((v) => typeof v === 'number' && v > 0);
      if (values.length) {
        totalRating += values.reduce((a, b) => a + b, 0) / values.length;
        ratingCount++;
      }
    }
  });

  const mockReview = {
    totalReviews: feedbacks.length,
    rating: ratingCount ? parseFloat((totalRating / ratingCount).toFixed(2)) : 0,
    reviews: feedbacks.map((f) => ({
      id: f._id,
      userId: f.userId,
      feedbackText: f.feedbackText,
      ratings: f.ratings,
      createdAt: f.createdAt,
      replies: f.replies,
    })),
  };

  // Final response
  const activeSubscription = await ActiveSubscription.findOne({
    subscriber: entityId,
    subscriberType: 'Entity',
  }).sort({ createdAt: -1 }).populate('plan').lean();

  const baseResponse = {
    _id: entity._id,
    entity_id: entity._id,
    name: entity.name,
    description: entity.description || '',
    email: entity.email,
    contact_no: entity.contact_no,
    address: entity.address,
    location: entity.location,
    // Labeled lat/lng extracted from GeoJSON coordinates [lng, lat]
    latitude: entity.location?.coordinates?.[1] ?? null,
    longitude: entity.location?.coordinates?.[0] ?? null,
    images: entity.images,
    optimizedImages: entity.optimizedImages,
    opening_time: entity.opening_time,
    closing_time: entity.closing_time,
    status: entity.status,
    audit_status: entity.audit_status,
    totalSeats,
    totalAvailableSeats,
    tables,
    pricePerHour: entity.pricePerHour || 0,
    pricePerDay: entity.pricePerDay || 0,
    pricePerMonth: entity.pricePerMonth || 0,
    venueTier: entity.venueTier || 'standard',
    isFoodOrderingMandatory: !!entity.isFoodOrderingMandatory,
    minimumFoodSpend: entity.minimumFoodSpend || 0,
    activity_status: entity.activity_status || 'Active',
    keyHighlights,
    weeklyAvailability: entity.weeklyAvailability,
    allowEventHosting: entity.allowEventHosting !== false,
    amenities: (entity.amenities || []).map((a) => ({
      _id: a.amenity?._id,
      type: a.amenity?.type,
      value: a.amenity?.value,
      description: a.amenity?.description,
      icon: a.amenity?.icon,
      isActive: a.amenity?.isActive,
      createdAt: a.amenity?.createdAt,
      status: a.status || 'Pending',
      verificationResult: a.verificationResult,
      imageUrl: a.imageUrl,
    })),
    spacetypes: (entity.spacetypes || []).map((s) => ({
      _id: s.spacetype?._id,
      type: s.spacetype?.type,
      value: s.spacetype?.value,
      description: s.spacetype?.description,
      icon: s.spacetype?.icon,
      isActive: s.spacetype?.isActive,
      createdAt: s.spacetype?.createdAt,
      status: s.status || 'Pending',
      verificationResult: s.verificationResult,
      imageUrl: s.imageUrl,
    })),
    gst: entity.gst,
    referredBy: entity.referredBy,
    referredOn: entity.createdAt,
    owner: entity.owner,
    mockReview,
    openingHours:
      entity.weeklyAvailability &&
      entity.weeklyAvailability.get &&
      entity.weeklyAvailability.get('Monday') &&
      entity.weeklyAvailability.get('Monday').shifts &&
      entity.weeklyAvailability.get('Monday').shifts[0]
        ? `${entity.weeklyAvailability.get('Monday').shifts[0].open} - ${entity.weeklyAvailability.get('Monday').shifts[0].close}`
        : 'Multiple Shifts',
    currentStatus: getEntityTimeStatus(entity),
    isOpenNow: getEntityTimeStatus(entity) === 'Open',
    bankDetails: entity.bankDetails,
    onboardingPayment: entity.onboardingPayment,
    subscription: activeSubscription,
    wifi: entity.wifi ? { ssid: entity.wifi.ssid, password: entity.wifi.password } : null,
  };

  return success(res, 200, 'Entity fetched', { data: baseResponse });
});

exports.getEntityProfile = asyncErrorHandler(async function (req, res, next) {
  const { entityId } = req.params;

  const entity = await Entity.findById(entityId)
    .select('+wifi +wifi.password')

    .populate('address')
    .populate('amenities.amenity')
    .populate('spacetypes.spacetype');

  if (!entity) {
    return next(new ErrorHandler('Entity not found', 404));
  }

  // Check if user is authorized to view this profile
  // Admin can view any profile. Entity owner/manager can view their own.
  if (req.user.role !== 'admin' && req.user.entity_id?.toString() !== entityId) {
    return next(
      new ErrorHandler('Forbidden - You do not have permission to view this profile', 403),
    );
  }

  const tables = await Table.find({ entity: entity._id });
  const totalSeats = tables.reduce((acc, table) => acc + (table.occupancy || 0), 0);
  const totalAvailableSeats = tables
    .filter((table) => table.isAvailable)
    .reduce((acc, table) => acc + (table.occupancy || 0), 0);

  // Admin + Custom Highlights
  const adminHighlights = await KeyHighlight.find({
    entityId,
    referenceId: { $ne: null },
  }).populate('referenceId', '_id name icon');

  const keyHighlights = [
    ...(entity.keyHighlights || []).filter((h) => h.isCustom).map((h) => formatHighlight(h, true)),

    ...adminHighlights
      .filter((h) => h.referenceId)
      .map((h) => ({
        _id: h.referenceId._id,
        id: h.referenceId._id,
        name: h.referenceId.name,
        label: h.referenceId.name,
        icon: h.referenceId.icon,
        color: '#000000',
        isCustom: false,
      })),
  ];

  // Rating calculation
  const feedbacks = Array.isArray(entity.feedback) ? entity.feedback : [];
  let totalRating = 0;
  let ratingCount = 0;

  feedbacks.forEach((f) => {
    if (f.ratings && typeof f.ratings === 'object') {
      const values = Object.values(f.ratings).filter((v) => typeof v === 'number' && v > 0);
      if (values.length) {
        totalRating += values.reduce((a, b) => a + b, 0) / values.length;
        ratingCount++;
      }
    }
  });

  const mockReview = {
    totalReviews: feedbacks.length,
    rating: ratingCount ? parseFloat((totalRating / ratingCount).toFixed(2)) : 0,
    reviews: feedbacks.map((f) => ({
      id: f._id,
      userId: f.userId,
      feedbackText: f.feedbackText,
      ratings: f.ratings,
      createdAt: f.createdAt,
      replies: f.replies,
    })),
  };
  const baseResponse = {
    _id: entity._id,
    entity_id: entity._id,
    name: entity.name,
    description: entity.description || '',
    email: entity.email,
    contact_no: entity.contact_no,
    address: entity.address,
    images: entity.images,
    opening_time: entity.opening_time,
    closing_time: entity.closing_time,
    status: entity.status,
    audit_status: entity.audit_status,
    totalSeats,
    totalAvailableSeats,
    tables,
    pricePerHour: entity.pricePerHour || 0,
    pricePerDay: entity.pricePerDay || 0,
    pricePerMonth: entity.pricePerMonth || 0,
    venueTier: entity.venueTier || 'standard',
    isFoodOrderingMandatory: !!entity.isFoodOrderingMandatory,
    minimumFoodSpend: entity.minimumFoodSpend || 0,
    activity_status: entity.activity_status || 'Active',
    keyHighlights,
    weeklyAvailability: entity.weeklyAvailability,
    specialHours: entity.specialHours,
    allowEventHosting: entity.allowEventHosting !== false,
    amenities: (entity.amenities || []).map((a) => ({
      _id: a.amenity?._id,
      type: a.amenity?.type,
      value: a.amenity?.value,
      description: a.amenity?.description,
      icon: a.amenity?.icon,
      isActive: a.amenity?.isActive,
      createdAt: a.amenity?.createdAt,
      status: a.status || 'Pending',
      verificationResult: a.verificationResult,
      imageUrl: a.imageUrl,
    })),
    spacetypes: (entity.spacetypes || []).map((s) => ({
      _id: s.spacetype?._id,
      type: s.spacetype?.type,
      value: s.spacetype?.value,
      description: s.spacetype?.description,
      icon: s.spacetype?.icon,
      isActive: s.spacetype?.isActive,
      createdAt: s.spacetype?.createdAt,
      status: s.status || 'Pending',
      verificationResult: s.verificationResult,
      imageUrl: s.imageUrl,
    })),
    gst: entity.gst,
    cashoutFrequency: entity.cashoutFrequency,
    lastCashoutDate: entity.lastCashoutDate,
    referredBy: entity.referredBy,
    referredOn: entity.createdAt,
    owner: entity.owner,
    mockReview,
    openingHours:
      entity.weeklyAvailability &&
      entity.weeklyAvailability.get &&
      entity.weeklyAvailability.get('Monday') &&
      entity.weeklyAvailability.get('Monday').shifts &&
      entity.weeklyAvailability.get('Monday').shifts[0]
        ? `${entity.weeklyAvailability.get('Monday').shifts[0].open} - ${entity.weeklyAvailability.get('Monday').shifts[0].close}`
        : 'Multiple Shifts',
    currentStatus: getEntityTimeStatus(entity),
    isOpenNow: getEntityTimeStatus(entity) === 'Open',
    bankDetails: entity.bankDetails, // Included for protected route
    onboardingPayment: entity.onboardingPayment,
    wifi: entity.wifi ? { ssid: entity.wifi.ssid, password: entity.wifi.password } : null,
  };

  return success(res, 200, 'Entity profile fetched', { data: baseResponse });
});
exports.updateProfile = asyncErrorHandler(async function (req, res) {
  const { role, user_id, entity_id } = req.user;
  let updateData = { ...req.body };

  if (role.toLowerCase() === 'professional') {
    const updatedUser = await User.findByIdAndUpdate(
      user_id,
      { $set: updateData },
      { new: true, runValidators: true },
    ).select('-password -otp -otpExpiry -refreshToken');

    if (!updatedUser) {
      return error(res, 404, 'User not found.');
    }

    return success(res, 200, 'Professional Profile Updated Successfully', {
      user: updatedUser,
    });
  }

  if (!['organisation', 'entity_manager', 'admin', 'referral_partner'].includes(role)) {
    return error(res, 403, 'Your role is not allowed to update profile here.');
  }

  const id = req.params.entityId ?? entity_id;

  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    return error(res, 400, 'Entity ID is missing or invalid');
  }

  // Handle isNewUser flag
  if ('isNewUser' in updateData) {
    const entity = await Entity.findById(id).select('owner');
    if (!entity || !entity.owner) {
      return error(res, 404, 'Entity or owner not found.');
    }

    await User.findByIdAndUpdate(entity.owner, {
      $set: { isNewUser: updateData.isNewUser },
    });
    delete updateData.isNewUser;
  }

  // Address handling
  if (updateData.address && typeof updateData.address === 'object') {
    // Manually compute formattedAddress since findOneAndUpdate bypasses the
    // Mongoose pre('save') hook that normally generates it.
    const addrData = updateData.address;
    if (!addrData.formattedAddress) {
      addrData.formattedAddress = [
        addrData.street,
        addrData.city,
        addrData.state,
        addrData.pincode,
        addrData.country,
      ]
        .filter(Boolean)
        .join(', ');
    }

    let targetAddressId = addrData._id;
    if (!targetAddressId || !mongoose.Types.ObjectId.isValid(String(targetAddressId))) {
      const existingEntity = await Entity.findById(id).select('address');
      if (existingEntity && existingEntity.address) {
        targetAddressId = existingEntity.address;
      } else {
        targetAddressId = new mongoose.Types.ObjectId();
      }
    }

    let addressDoc = await Address.findOneAndUpdate(
      { _id: targetAddressId },
      addrData,
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    updateData.address = addressDoc._id;

    try {
      const geo = await geocodeAddress(addressDoc.formattedAddress);
      if (geo) {
        updateData.location = { type: 'Point', coordinates: [geo.lng, geo.lat] };
      }
      // If geo is null, don't update location - keep existing
    } catch (err) {
      logger.warn('Geocoding failed during entity update: %s', err.message);
      // Don't set fake coordinates on error
    }
  }

  if (updateData.keyHighlights && Array.isArray(updateData.keyHighlights)) {
    updateData.keyHighlights = updateData.keyHighlights.map((kh) => {
      const item = { ...kh };
      if (
        !item._id ||
        (typeof item._id === 'string' && !mongoose.Types.ObjectId.isValid(item._id))
      ) {
        delete item._id;
      }
      return {
        ...item,
        name: item.name || item.label || '',
        label: item.label || item.name || '',
        icon: item.icon || 'Star',
        color: item.color || '#000000',
      };
    });
  }

  // Handle amenities - ensure proper structure with just the ID reference
  if (updateData.amenities && Array.isArray(updateData.amenities)) {
    // Filter out invalid entries and ensure proper structure
    const validAmenities = updateData.amenities
      .filter((a) => {
        // Check if amenity ID exists (either as direct ID or nested object)
        const amenityId = a.amenity?._id || a.amenity;
        return amenityId && mongoose.Types.ObjectId.isValid(String(amenityId));
      })
      .map((a) => ({
        amenity: a.amenity?._id || a.amenity, // Extract ID if populated object
        status: a.status || 'Pending',
        isVerified: a.isVerified || false,
        imageUrl: a.imageUrl || null,
        verificationResult: a.verificationResult || '',
      }));

    // Only include if we have valid amenities, otherwise remove from update to keep existing
    if (validAmenities.length > 0) {
      updateData.amenities = validAmenities;
    } else {
      delete updateData.amenities;
    }
  }

  // Handle spacetypes - ensure proper structure with just the ID reference
  if (updateData.spacetypes && Array.isArray(updateData.spacetypes)) {
    // Filter out invalid entries and ensure proper structure
    const validSpacetypes = updateData.spacetypes
      .filter((s) => {
        // Check if spacetype ID exists (either as direct ID or nested object)
        const spacetypeId = s.spacetype?._id || s.spacetype;
        return spacetypeId && mongoose.Types.ObjectId.isValid(String(spacetypeId));
      })
      .map((s) => ({
        spacetype: s.spacetype?._id || s.spacetype, // Extract ID if populated object
        status: s.status || 'Pending',
        isVerified: s.isVerified || false,
        imageUrl: s.imageUrl || null,
        verificationResult: s.verificationResult || '',
      }));

    // Only include if we have valid spacetypes, otherwise remove from update to keep existing
    if (validSpacetypes.length > 0) {
      updateData.spacetypes = validSpacetypes;
    } else {
      delete updateData.spacetypes;
    }
  }
  // Encrypt wifi password if updating
  if (updateData?.wifi) {
    updateData.wifi = {
      ssid: updateData.wifi.ssid || '',
      password: updateData.wifi.password
        ? isEncryptedWifi(updateData.wifi.password)
          ? updateData.wifi.password
          : encryptWifi(updateData.wifi.password)
        : '',
    };
  }

  if (updateData.contact_no) {
    if (!validatePhoneNumber(updateData.contact_no)) {
      return error(
        res,
        400,
        'Invalid contact number format. Please enter a valid 10-digit number or with country code.',
      );
    }
    updateData.contact_no = formatPhoneNumber(updateData.contact_no);
  }

  updateData.isFoodOrderingMandatory = false;
  updateData.minimumFoodSpend = 0;

  const updatedProfile = await Entity.findByIdAndUpdate(
    id,
    { $set: updateData },
    { new: true, runValidators: true },
  )
    .populate('owner')
    .populate('amenities.amenity')
    .populate('spacetypes.spacetype')
    .populate('tables')
    .populate('address')
    .select('+pricePerHour');

  if (!updatedProfile) {
    return error(res, 404, 'Entity not found.');
  }

  invalidateEntityCache(id);

  // SAFE NOTIFICATION
  if (updatedProfile?.owner?._id) {
    await createAndQueueNotification(
      updatedProfile.owner._id,
      NOTIFICATION_TYPES.GENERAL,
      'entity_profile_updated',
      { entityName: updatedProfile.name },
      `Entity Profile Updated`,
      `Your entity "${updatedProfile.name}" profile has been updated.`,
      { entityId: updatedProfile._id.toString(), url: '/entity-manager' },
    );
  }
  await checkAndMarkOnboardingComplete(updatedProfile);
  success(res, 200, 'Entity Updated Successfully', { data: updatedProfile });
});

/**
 * @description Updates the opening and closing times and status for an entity.
 * @route PUT /api/entities/timing
 * @param {object} req - The request object containing the updated status.
 * @param {object} res - The response object.
 */
exports.updateEntityTiming = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params; // Assuming entityId is passed in params
  const { status, weeklyAvailability, specialHours } = req.body;

  const updateData = {};
  if (status) updateData.status = status;
  if (weeklyAvailability) updateData.weeklyAvailability = weeklyAvailability;
  if (specialHours) updateData.specialHours = specialHours;

  const updatedEntity = await Entity.findByIdAndUpdate(entityId, updateData, {
    new: true,
    runValidators: true,
  });

  if (!updatedEntity) {
    return error(res, 404, 'Entity not found.');
  }

  invalidateEntityCache(entityId);

  success(res, 200, 'Entity timings updated successfully', { data: updatedEntity });
});

exports.updateKitchenStatus = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;
  const { status } = req.body;

  if (!['normal', 'busy'].includes(status)) {
    return error(res, 400, 'Invalid kitchen status. Use "normal" or "busy".');
  }

  const entity = await Entity.findByIdAndUpdate(
    entityId,
    { kitchenStatus: status },
    { new: true, runValidators: true },
  );

  if (!entity) return error(res, 404, 'Entity not found.');

  invalidateEntityCache(entityId);
  success(res, 200, `Kitchen status updated to ${status}`, {
    kitchenStatus: entity.kitchenStatus,
  });
});

/**
 * @description Approves or rejects an entity, updating its status.
 * This is an administrative action.
 * @route PUT /api/entities/:entityId/status
 * @param {object} req - The request object containing the entity ID in params and the new status in body.
 * @param {object} res - The response object.
 */
exports.approveRejectEntity = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;
  const { status } = req.body;

  if (!status || !['Approved', 'Rejected', 'Pending'].includes(status)) {
    return error(
      res,
      400,
      'Invalid status provided. Must be "Approved", "Rejected", or "Pending".',
    );
  }

  // Find the entity first to perform checks and then update
  const entity = await Entity.findById(entityId)
    .populate({
      path: 'tables',
      select: 'table_no occupancy available_seats isAvailable',
    })
    .populate({
      path: 'amenities.amenity',
      select: '_id type value isVerified',
    })
    .populate({
      path: 'spacetypes.spacetype',
      select: '_id type value isVerified',
    })
    .populate('owner')
    .populate('referredBy');

  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  if (status === 'Approved') {
    // --- Perform Checks for Approval ---

    // 0. Check onboarding payment status
    // const paymentStatus = entity.onboardingPayment?.status;
    // if (paymentStatus !== 'completed' && paymentStatus !== 'waived') {
    //   return error(res, 400, 'Approval failed: Onboarding payment is pending. Entity must complete the onboarding fee payment before approval.');
    // }

    // 1. At least 1 active table
    const activeTables = entity.tables.filter((table) => table.isAvailable);
    if (activeTables.length === 0) {
      return error(res, 400, 'Approval failed: Entity must have at least one active table.');
    }

    // 2. At least 1 image in profile
    if (!entity.images || entity.images.length === 0) {
      return error(res, 400, 'Approval failed: Entity must have at least one profile image.');
    }

    // 3. Basic profile information (name, email, contact, address, opening/closing times)
    if (!entity.name || !entity.email || !entity.contact_no || !entity.address) {
      return error(
        res,
        400,
        'Approval failed: Basic profile information (name, email, contact, address) is incomplete.',
      );
    }
    if (!entity.weeklyAvailability) {
      return error(res, 400, 'Approval failed: Entity weeklyAvailability is not set.');
    }

    // 4. Amenities: at least one verified amenity
    // Assuming amenity status and verification is on the nested amenity object within the entity
    const verifiedAmenities = entity.amenities.filter(
      (a) => a.status === 'Approved' && a.isVerified,
    );
    if (verifiedAmenities.length === 0) {
      return error(res, 400, 'Approval failed: Entity must have at least one verified amenity.');
    }

    // 5. Space Types: at least one verified space type
    // Assuming spacetype status and verification is on the nested spacetype object within the entity
    const verifiedSpaceTypes = entity.spacetypes.filter(
      (s) => s.status === 'Approved' && s.isVerified,
    );
    if (verifiedSpaceTypes.length === 0) {
      return error(res, 400, 'Approval failed: Entity must have at least one verified space type.');
    }

    // 6. GST details provided and verified (if required - assuming it's always required for approval)
    // if (!entity.gst || !entity.gst.gstNumber || !entity.gst.fileUrl || entity.gst.status !== 'Approved' || !entity.gst.isVerified) {
    //   return error(res, 400, 'Approval failed: GST details are incomplete or not verified.');
    // }
  }

  // If checks pass, or if status is not 'Approved', proceed with the update
  entity.audit_status = status;
  if (status === 'Approved') {
    entity.activity_status = 'Active';
    entity.status = 'Open';
  } else {
    entity.activity_status = 'Deactive';
  }
  await entity.save();
  invalidateEntityCache(entityId);

  // Send notification to entity owner
  if (entity.owner) {
    let fcmTitle, fcmBody, templateName;
    if (status === 'Approved') {
      fcmTitle = `Your Entity ${entity.name} is Approved!`;
      fcmBody = `Congratulations! Your entity "${entity.name}" has been approved and is now live.`;
      templateName = 'entity_approved';
    } else if (status === 'Rejected') {
      fcmTitle = `Your Entity ${entity.name} was Rejected`;
      fcmBody = `We regret to inform you that your entity "${entity.name}" has been rejected. Please contact support for more details.`;
      templateName = 'entity_rejected';
    }

    if (fcmTitle && fcmBody && templateName) {
      await createAndQueueNotification(
        entity.owner._id,
        NOTIFICATION_TYPES.GENERAL, // Using GENERAL type for entity status
        templateName,
        { entityName: entity.name, status: status },
        fcmTitle,
        fcmBody,
        { entityId: entity._id.toString(), status: status, url: '/entity-manager' },
      );
    }
  }

  // Handle referral bonus and notification if approved
  if (status === 'Approved') {
    if (entity.referredBy) {
      const referralConfig = require('../config/referral');
      let referralBonus = 0;

      if (referralConfig.commission.percentage > 0) {
        referralBonus =
          (referralConfig.commission.onboardingFee * referralConfig.commission.percentage) / 100;
      } else {
        referralBonus = referralConfig.commission.fixedAmount;
      }

      const referrer = await User.findById(entity.referredBy);

      if (referrer && referrer.role === 'referral_partner') {
        // Create a CreditPoint document for the referral bonus
        await CreditPoint.create({
          userId: referrer._id,
          points: referralBonus,
          source: 'REFERRAL',
          sourceId: entityId, // Reference the entity that was approved
          onModel: 'Entity',
          remarks: `Referral bonus for entity ${entity.name}`,
          status: 'ACTIVE',
        });

        // Find and update the existing referral entry
        const referral = await Referral.findById(entity.referralId);
        if (referral) {
          referral.status = 'Approved';
          referral.earnings = referralBonus;
          referral.payoutStatus = 'Pending';
          await referral.save();
        }

        // Notify referral partner about the approved entity
        await createAndQueueNotification(
          referrer._id,
          NOTIFICATION_TYPES.GENERAL, // Using GENERAL type for referral
          'referral_entity_approved',
          { entityName: entity.name, referralBonus: referralBonus },
          `Entity ${entity.name} Approved!`,
          `The entity "${entity.name}" you referred has been approved. You earned ${referralBonus} points!`,
          { entityId: entity._id.toString(), url: '/entity-manager' },
        );
      }
    }
  }

  success(res, 200, `Entity status updated to ${status} successfully`, { data: entity });
});

exports.addRemoveAmenity = asyncErrorHandler(async (req, res) => {
  const { entityId, amenityId } = req.params;

  const entity = await Entity.findById(entityId);
  if (!entity) {
    return error(res, 404, 'Entity not found.');
  }

  const amenityIndex = entity.amenities.findIndex((a) => a.amenity.toString() === amenityId);
  let message;

  if (amenityIndex > -1) {
    // Amenity exists, remove it
    entity.amenities.splice(amenityIndex, 1);
    message = 'Amenity removed successfully.';
  } else {
    // Amenity does not exist, add it with default status 'Pending'
    entity.amenities.push({
      amenity: amenityId,
      status: 'Pending',
      isVerified: false,
      imageUrl: null,
      verificationResult: null,
    });
    message = 'Amenity added successfully.';
  }

  await entity.save();
  invalidateEntityCache(entity._id);
  await checkAndMarkOnboardingComplete(entity);
  success(res, 200, message, { data: entity });
});

/**
 * @description Toggles the status of a specific space type for an entity.
 * @route PUT /api/entities/:id/spacetypes/:spaceTypeId/status
 * @param {object} req - The request object containing entity ID, space type ID, and new status.
 * @param {object} res - The response object.
 */
exports.addRemoveSpaceType = asyncErrorHandler(async (req, res) => {
  const { entityId, spaceTypeId } = req.params;

  const entity = await Entity.findById(entityId);
  if (!entity) {
    return error(res, 404, 'Entity not found.');
  }

  const spaceTypeIndex = entity.spacetypes.findIndex((s) => s.spacetype.toString() === spaceTypeId);
  let message;

  if (spaceTypeIndex > -1) {
    // SpaceType exists, remove it
    entity.spacetypes.splice(spaceTypeIndex, 1);
    message = 'Space Type removed successfully.';
  } else {
    // SpaceType does not exist, add it with default status 'Pending'
    entity.spacetypes.push({
      spacetype: spaceTypeId,
      status: 'Pending',
      isVerified: false,
      imageUrl: null,
      verificationResult: null,
    });
    message = 'Space Type added successfully.';
  }

  await entity.save();
  invalidateEntityCache(entity._id);
  await checkAndMarkOnboardingComplete(entity);
  success(res, 200, message, { data: entity });
});

/**
 * @description Deletes an entity by its ID. This is an administrative action. * @route DELETE /api/entities/:entityId
 * @param {object} req - The request object containing the entity ID in params.
 * @param {object} res - The response object.
 */
exports.deleteEntity = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;

  const entity = await Entity.findById(entityId);
  if (!entity) return error(res, 404, 'Entity not found');
  if (entity.isDeleted) return error(res, 400, 'Entity is already deleted');

  entity.isDeleted = true;
  await entity.save();

  invalidateEntityCache(entityId);

  success(res, 200, 'Entity soft deleted successfully', { id: entity._id, name: entity.name });
});

/**
 * @description Restores a soft-deleted entity. This is an administrative action.
 * @route PATCH /api/admin/entities/:entityId/restore
 * @param {object} req - The request object containing the entity ID in params.
 * @param {object} res - The response object.
 */
exports.restoreEntity = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;

  // We must bypass the isDeleted filter to find the deleted entity
  const entity = await Entity.findOne({ _id: entityId, isDeleted: true }, null, {
    _includeDeleted: true,
  });
  if (!entity) return error(res, 404, 'Deleted entity not found');

  entity.isDeleted = false;
  await entity.save();

  invalidateEntityCache(entityId);

  success(res, 200, 'Entity restored successfully', { id: entity._id, name: entity.name });
});

exports.entityVerification = asyncErrorHandler(async function (req, res) {
  const { entityId, verifications } = req.body;

  if (!entityId || !verifications || !Array.isArray(verifications)) {
    return error(res, 400, 'Invalid request body. Expected entityId and verifications array.');
  }

  const entity = await Entity.findById(entityId);
  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  const results = [];

  for (const verificationItem of verifications) {
    const { type, id, imageUrl, gstNumber } = verificationItem;

    if (!imageUrl) {
      results.push({
        type,
        id,
        error: 'Missing imageUrl',
        status: 'Error',
        isVerified: false,
      });
      continue;
    }

    try {
      let title = '';
      let extraInstructions = '';
      let updateField = '';
      let itemToUpdate = null;

      if (type === 'amenity') {
        // Try to find by subdocument ID first, then by MasterData ID
        const item =
          entity.amenities.id(id) ||
          entity.amenities.find((a) => a.amenity && a.amenity.toString() === id);
        const actualMasterDataId = item ? item.amenity : id;
        itemToUpdate = item;

        const amenityDoc =
          await MasterData.findById(actualMasterDataId).select('value description');
        title = amenityDoc ? amenityDoc.value : 'amenity image';
        extraInstructions =
          'Treat related equipment (like Wi-Fi routers or modems) as valid representations of Free Wi-Fi if they clearly indicate the amenity.';
        updateField = 'amenities';
      } else if (type === 'spaceType') {
        // Try to find by subdocument ID first, then by MasterData ID
        const item =
          entity.spacetypes.id(id) ||
          entity.spacetypes.find((s) => s.spacetype && s.spacetype.toString() === id);
        const actualMasterDataId = item ? item.spacetype : id;
        itemToUpdate = item;

        const spaceTypeDoc =
          await MasterData.findById(actualMasterDataId).select('value description');
        title = spaceTypeDoc ? spaceTypeDoc.value : 'space type image';
        updateField = 'spacetypes';
      } else if (type === 'gst') {
        title = 'GST Certificate';
        updateField = 'gst';
        // GST is handled differently, no itemToUpdate in an array
      } else {
        results.push({
          type,
          id,
          error: 'Unknown verification type',
          status: 'Error',
          isVerified: false,
        });
        continue;
      }

      let verificationReason = '';

      let isVerified = false;

      let isRejected = false;

      let bedrockResponse = null; // Declare bedrockResponse here
      let aiAuditResult = null; // Declare local AI result

      if (type === 'gst') {
        // For GST, we don't use Bedrock image analysis
        isVerified = true; // Assume verified if uploaded
        verificationReason = 'GST certificate uploaded. Manual verification may be required.';
      } else {
        // Try Local Heuristic AI Audit first
        aiAuditResult = await performAiAudit(imageUrl, title || type);

        if (aiAuditResult.success && aiAuditResult.status === 'Approved') {
          isVerified = true;
          isRejected = false;
          verificationReason = aiAuditResult.reasoning || 'Verified by System Audit.';
          logger.info(
            `Local Audit Verified for ${type} ${title}: (Score: ${aiAuditResult.confidenceScore})`,
          );
        } else {
          // Fallback to Bedrock if Local AI is Rejected, Review, or Uncertain
          const reasonPrefix =
            aiAuditResult.status === 'Uncertain'
              ? 'Local AI uncertain'
              : `Local AI ${aiAuditResult.status} (Score: ${aiAuditResult.confidenceScore || 0})`;

          logger.info(`${reasonPrefix} for ${type} ${title}. Falling back to Bedrock.`);

          try {
            bedrockResponse = await invokeBedrockImageAnalysis(
              imageUrl,
              process.env.BEDROCK_VISION_MODEL_ID,
              { type, title },
            );

            if (bedrockResponse && bedrockResponse.isVerified !== undefined) {
              isVerified = bedrockResponse.isVerified;
              isRejected = !isVerified;
              verificationReason = isVerified
                ? 'Verified by System Audit (Fallback).'
                : `Rejected by System Audit (Fallback): ${bedrockResponse.verificationResults?.reason || 'Image quality or relevance issues'}`;
              logger.info(
                `Bedrock Fallback result for ${type} ${title}: ${isVerified ? 'Verified' : 'Rejected'}`,
              );
            } else {
              isVerified = false;
              isRejected = false; // Set to false to indicate "Review" status
              verificationReason =
                'System analysis did not return a definitive result. Manual review required.';
            }
          } catch (err) {
            logger.error(`Bedrock fallback failed for ${type} ${title}:`, err);
            isVerified = false;
            isRejected = false;
            verificationReason = 'Audit failed (Local & Fallback). Manual review required.';
          }
        }
      }

      // Ensure verificationReason is always a string
      verificationReason = verificationReason || '';

      // Update entity document based on verification type
      if (type === 'amenity' && itemToUpdate) {
        if (!isVerified && !isRejected) {
          itemToUpdate.status = 'Review';
        } else {
          itemToUpdate.status = isRejected ? 'Rejected' : 'Approved';
        }
        itemToUpdate.isVerified = isVerified;
        itemToUpdate.imageUrl = imageUrl;
        itemToUpdate.verificationResult = verificationReason;
        itemToUpdate.bedrockVerified = bedrockResponse ? bedrockResponse.isVerified : false;
        itemToUpdate.localAiVerified = aiAuditResult ? aiAuditResult.isVerified : false;
      } else if (type === 'spaceType' && itemToUpdate) {
        if (!isVerified && !isRejected) {
          itemToUpdate.status = 'Review';
        } else {
          itemToUpdate.status = isRejected ? 'Rejected' : 'Approved';
        }
        itemToUpdate.isVerified = isVerified;
        itemToUpdate.imageUrl = imageUrl;
        itemToUpdate.verificationResult = verificationReason;
        itemToUpdate.bedrockVerified = bedrockResponse ? bedrockResponse.isVerified : false;
        itemToUpdate.localAiVerified = aiAuditResult ? aiAuditResult.isVerified : false;
      } else if (type === 'gst') {
        entity.gst.gstNumber = gstNumber;
        entity.gst.fileUrl = imageUrl; // Use fileUrl as per model, but still receive imageUrl from frontend
        entity.gst.status = isRejected ? 'Rejected' : 'Approved';
        entity.gst.verificationResult = verificationReason;
        entity.gst.isVerified = isVerified;
        entity.gst.bedrockVerified = bedrockResponse ? bedrockResponse.isVerified : false;
        entity.gst.localAiVerified = aiAuditResult ? aiAuditResult.isVerified : false;
        entity.gst.uploadedAt = new Date();
      }

      results.push({
        type,
        id,
        title,
        imageUrl,
        verificationDetails: verificationReason,
        status: !isVerified && !isRejected ? 'Review' : isRejected ? 'Rejected' : 'Approved',
        isVerified: isVerified,
        bedrockVerified: bedrockResponse ? bedrockResponse.isVerified : false,
        localAiVerified: aiAuditResult ? aiAuditResult.isVerified : false,
      });
    } catch (err) {
      logger.error('Verification failed for %s %s: %O', type, id, err);
      results.push({
        type,
        id,
        error: err.message,
        status: 'Error',
        isVerified: false,
      });
    }
  }

  // --- Save entity ---
  try {
    await entity.save({ validateBeforeSave: false });
    invalidateEntityCache(entity._id);
  } catch (saveError) {
    logger.error('Failed to save entity after verification: %O', saveError);
    return error(res, 500, 'Failed to save entity after verification');
  }

  // Notify entity owner about verification results
  if (entity.owner) {
    for (const result of results) {
      if (result.status !== 'Error') {
        const fcmTitle = `Entity Verification Update: ${result.type} ${result.status}`;
        const fcmBody = `Your ${result.type} (${result.title}) for entity "${entity.name}" has been ${result.status.toLowerCase()}. Details: ${result.verificationDetails}`;
        await createAndQueueNotification(
          entity.owner,
          NOTIFICATION_TYPES.GENERAL,
          'entity_verification_update',
          {
            entityName: entity.name,
            verificationType: result.type,
            status: result.status,
            details: result.verificationDetails,
          },
          fcmTitle,
          fcmBody,
          {
            entityId: entity._id.toString(),
            verificationType: result.type,
            status: result.status,
            url: '/entity-manager',
          },
        );
      }
    }
  }

  const hasErrors = results.some((r) => r.status === 'Error');
  const successCount = results.filter((r) => r.status !== 'Error').length;

  return res.status(hasErrors ? 207 : 200).json({
    success: !hasErrors,
    message: hasErrors
      ? `Partially completed: ${successCount}/${results.length} processed`
      : 'All items processed successfully',
    data: results,
    summary: {
      total: results.length,
      successful: successCount,
      failed: results.length - successCount,
    },
  });
});

exports.generateEntityQRCode = asyncErrorHandler(async (req, res, next) => {
  const { entityId } = req.params;

  try {
    const frontendBaseUrl = (process.env.FRONTEND_URL || '').replace(/\/$/, '');
    const redirectPath = `/send-money/${entityId}`;
    const signInUrl = `${frontendBaseUrl}/signin?redirect=${encodeURIComponent(redirectPath)}&qr=true`;

    logger.debug('Generated QR Code URL: %s', signInUrl); // Log the URL for testing

    const qrCodeDataUrl = await QRCode.toDataURL(signInUrl);
    success(res, 200, 'QR code generated successfully', { data: qrCodeDataUrl });
  } catch (err) {
    return error(res, 500, 'Failed to generate QR code');
  }
});

exports.downloadEntityQRCode = asyncErrorHandler(async (req, res, next) => {
  const { entityId } = req.params;
  const entity = await Entity.findById(entityId);
  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  try {
    const frontendBaseUrl = (process.env.FRONTEND_URL || '').replace(/\/$/, '');
    const redirectPath = `/send-money/${entityId}`;
    const signInUrl = `${frontendBaseUrl}/signin?redirect=${encodeURIComponent(redirectPath)}&qr=true`;

    const qrCodeBuffer = await QRCode.toBuffer(signInUrl, {
      width: 500,
      margin: 2,
    });

    res.setHeader('Content-Type', 'image/png');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename=qr-code-${entity.name.replace(/\s+/g, '-').toLowerCase()}.png`,
    );
    res.send(qrCodeBuffer);
  } catch (err) {
    logger.error('Error generating QR code for download: %O', err);
    return error(res, 500, 'Failed to generate QR code for download');
  }
});

/**
 * @description Creates a Razorpay order for entity onboarding payment.
 * @route POST /api/entity/:entityId/onboarding-payment/create
 * @access Private (Entity Owner/Manager or Admin)
 */
exports.createOnboardingPaymentOrder = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;

  const entity = await Entity.findById(entityId).populate('owner').populate('address');
  if (!entity) {
    return error(res, 400, 'Entity not found');
  }

  // Check if payment is already completed or waived
  if (entity.onboardingPayment?.status === 'completed') {
    return error(res, 400, 'Onboarding payment already completed');
  }
  if (entity.onboardingPayment?.status === 'waived') {
    return error(res, 400, 'Onboarding payment has been waived');
  }

  // Use the amount stored in the database as the source of truth.
  // This allows admins to manually override the fee for specific entities.
  const onboardingFee = entity.onboardingPayment?.amount || 5000;

  try {
    // Create Razorpay order
    const order = await razorpayService.createRazorpayOrder(onboardingFee, 'INR');

    // Store order ID in entity
    entity.onboardingPayment = {
      ...entity.onboardingPayment,
      status: 'pending',
      orderId: order.id,
      amount: onboardingFee,
    };
    await entity.save();
    invalidateEntityCache(entity._id);

    success(res, 200, 'Onboarding payment order created', {
      data: {
        orderId: order.id,
        amount: order.amount, // Amount in paise
        currency: order.currency,
        entityId: entity._id,
        entityName: entity.name,
      },
    });
  } catch (err) {
    logger.error('Error creating onboarding payment order: %O', err);
    return error(res, 500, 'Failed to create payment order');
  }
});

/**
 * @description Verifies the onboarding payment and updates entity status.
 * @route POST /api/entity/:entityId/onboarding-payment/verify
 * @access Private (Entity Owner/Manager or Admin)
 */
exports.verifyOnboardingPayment = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;
  const { orderId, paymentId, signature } = req.body;

  if (!orderId || !paymentId || !signature) {
    return error(res, 400, 'Missing required payment verification fields');
  }

  const entity = await Entity.findById(entityId).populate('owner');
  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  // Verify stored order ID matches
  if (entity.onboardingPayment?.orderId !== orderId) {
    return error(res, 400, 'Order ID mismatch');
  }

  // Verify payment signature
  const isSignatureValid = razorpayService.verifyPaymentSignature(orderId, paymentId, signature);
  if (!isSignatureValid) {
    return error(res, 400, 'Invalid payment signature');
  }

  // Update entity onboarding payment status
  entity.onboardingPayment.status = 'completed';
  entity.onboardingPayment.paymentId = paymentId;
  entity.onboardingPayment.paidAt = new Date();
  await entity.save();
  invalidateEntityCache(entity._id);

  // Send notification to entity owner
  if (entity.owner) {
    await createAndQueueNotification(
      entity.owner._id,
      NOTIFICATION_TYPES.GENERAL,
      'onboarding_payment_completed',
      { entityName: entity.name, amount: entity.onboardingPayment.amount },
      'Onboarding Payment Successful!',
      `Your onboarding payment of ₹${entity.onboardingPayment.amount} for "${entity.name}" has been received.`,
      { entityId: entity._id.toString(), url: '/entity-manager' },
    );
  }

  success(res, 200, 'Onboarding payment verified successfully', {
    entityId: entity._id,
    paymentStatus: 'completed',
    paidAt: entity.onboardingPayment.paidAt,
  });
});

/**
 * @description Admin can waive the onboarding fee for an entity.
 * @route POST /api/admin/entity/:entityId/onboarding-payment/waive
 * @access Private (Admin only)
 */
exports.waiveOnboardingPayment = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;

  if (req.user.role !== 'admin') {
    return error(res, 403, 'Only admins can waive onboarding payment');
  }

  const entity = await Entity.findById(entityId).populate('address');
  if (!entity) {
    return error(res, 400, 'Entity not found');
  }

  if (entity.onboardingPayment?.status === 'completed') {
    return error(res, 400, 'Cannot waive: Payment already completed');
  }

  // Determine the canonical amount (city-specific or global)
  const globalFee = referralConfig.commission.onboardingFee || 1000;
  let canonicalAmount = globalFee;

  if (entity.address?.city) {
    const cityLocation = await ServiceLocation.findOne({
      city: entity.address.city,
      isActive: true,
    });
    if (cityLocation && cityLocation.onboardingCharge !== undefined) {
      canonicalAmount = cityLocation.onboardingCharge;
    }
  }

  entity.onboardingPayment = {
    ...entity.onboardingPayment,
    status: 'waived',
    amount: canonicalAmount,
    paidAt: new Date(),
  };
  await entity.save();
  invalidateEntityCache(entity._id);

  success(res, 200, 'Onboarding payment waived successfully', {
    entityId: entity._id,
    paymentStatus: 'waived',
  });
});

/**
 * @description Admin can update the onboarding fee amount.
 * @route PUT /api/admin/entity/:entityId/onboarding-fee
 * @access Private (Admin only)
 */
exports.updateOnboardingFee = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;
  const { amount } = req.body;

  if (req.user.role !== 'admin') {
    return error(res, 403, 'Only admins can update the onboarding fee');
  }

  if (amount === undefined || isNaN(amount) || amount < 0) {
    return error(res, 400, 'Valid amount is required');
  }

  const entity = await Entity.findById(entityId);
  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  entity.onboardingPayment = {
    ...entity.onboardingPayment,
    amount: Number(amount)
  };
  
  await entity.save();
  invalidateEntityCache(entity._id);

  success(res, 200, 'Onboarding fee updated successfully', {
    entityId: entity._id,
    amount: entity.onboardingPayment.amount,
  });
});

/**
 * @description Admin can generate a 1-time payment link for onboarding fee.
 * @route POST /api/admin/entity/:entityId/onboarding-payment/link
 * @access Private (Admin only)
 */
exports.generateOnboardingPaymentLink = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;

  // Allow admins and the entity manager who owns the entity
  const isEntityOwner = req.user.role === 'entity_manager' && req.user.entity_id && req.user.entity_id.toString() === entityId;
  const isAdmin = req.user.role === 'admin';

  if (!isAdmin && !isEntityOwner) {
    return error(res, 403, 'Unauthorized to generate payment links');
  }

  const entity = await Entity.findById(entityId);
  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  // Allow generating link even if completed, so users can upgrade their plan.

  const amount = entity.onboardingPayment?.amount || 1000;
  
  try {
    const token = jwt.sign(
      { entityId: entity._id, purpose: 'onboarding_payment' },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    const frontendBaseUrl = (process.env.FRONTEND_URL || 'https://workleisure.in').replace(/\/+$/, '');
    const paymentLink = `${frontendBaseUrl}/pay-onboarding?token=${token}`;

    success(res, 200, 'Payment link generated successfully', {
      paymentLink,
      id: token // Using token as ID for consistency
    });
  } catch (err) {
    logger.error('Error creating payment link token: %O', err);
    return error(res, 500, 'Failed to generate payment link');
  }
});

/**
 * @description Get entity onboarding payment details using a JWT token
 * @route GET /api/v1/entity/pay-onboarding/details
 * @access Public
 */
exports.getOnboardingPaymentDetailsViaToken = asyncErrorHandler(async (req, res) => {
  const { token } = req.query;
  if (!token) {
    return error(res, 400, 'Token is required');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.purpose !== 'onboarding_payment') {
      return error(res, 400, 'Invalid token purpose');
    }
  } catch (err) {
    return error(res, 401, 'Invalid or expired token');
  }

  const entity = await Entity.findById(decoded.entityId).select('name email contact_no onboardingPayment');
  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  success(res, 200, 'Details fetched successfully', {
    data: {
      name: entity.name,
      email: entity.email,
      contact: entity.contact_no,
      amount: entity.onboardingPayment?.amount || 5000,
      status: entity.onboardingPayment?.status || 'pending',
    }
  });
});

/**
 * @description Create a Razorpay order for onboarding payment using a JWT token
 * @route POST /api/v1/entity/pay-onboarding/order
 * @access Public
 */
exports.createOnboardingPaymentOrderViaToken = asyncErrorHandler(async (req, res) => {
  const { token, planId, selectedDuration, pricingOptionId: bodyPricingOptionId } = req.body;
  if (!token) {
    return error(res, 400, 'Token is required');
  }

  // Backwards compatibility for hardcoded logic (optional)
  const { plan, duration } = req.body;

  let selectedPlan;
  let onboardingFee = 0;
  let isTrial = false;
  let planDuration = 'month';
  let planName = 'Custom Plan';
  let exactExpiryDate = null;
  let chosenPricingOptionId = null;
  
  if (planId) {
    selectedPlan = await Plan.findById(planId);
    if (!selectedPlan) {
      return error(res, 400, 'Invalid plan selected');
    }

    let chosenOption = null;
    if (selectedPlan.pricingOptions && selectedPlan.pricingOptions.length > 0) {
      if (bodyPricingOptionId) {
        chosenOption =
          selectedPlan.pricingOptions.id?.(bodyPricingOptionId) ||
          selectedPlan.pricingOptions.find((o) => String(o._id) === String(bodyPricingOptionId));
      }
      if (!chosenOption && selectedDuration) {
        chosenOption = selectedPlan.pricingOptions.find(
          (o) => o.duration === selectedDuration || o.label === selectedDuration,
        );
      }
    }

    if (chosenOption) {
      onboardingFee = chosenOption.price;
      planDuration = chosenOption.duration;
      planName = `${selectedPlan.name} (${chosenOption.label})`;
      isTrial = isPricingOptionFreeTrial(chosenOption);
      exactExpiryDate = null;
      chosenPricingOptionId = chosenOption._id;
    } else {
      onboardingFee = selectedPlan.planPrice || 0;
      isTrial = selectedPlan.hasFreeTrial;
      planDuration = selectedPlan.period || 'month';
      planName = selectedPlan.name || 'Custom Plan';
    }
  } else if (plan && duration) {
    // Old legacy logic
    const PRICING = {
      ECONOMICAL: { '1_month': 0, '3_months': 1000, '1_year': 5000 },
      PREMIUM: { '3_months': 2500, '1_year': 10000 },
      VIP: { '3_months': 5000, '1_year': 15000 }
    };
    if (!PRICING[plan] || PRICING[plan][duration] === undefined) {
      return error(res, 400, 'Invalid plan or duration selected');
    }
    onboardingFee = PRICING[plan][duration];
    isTrial = duration === '1_month' || duration === '3_months';
    planDuration = duration;
    planName = plan;
  } else {
    return error(res, 400, 'Plan selection is required');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.purpose !== 'onboarding_payment') {
      return error(res, 400, 'Invalid token purpose');
    }
  } catch (err) {
    return error(res, 401, 'Invalid or expired token');
  }

  const entity = await Entity.findById(decoded.entityId);
  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  // Allow order creation even if completed, so users can upgrade their plan.

  try {
    if (onboardingFee === 0) {
      // Handle free trial immediately without Razorpay
      const getExpiryDate = (startDate, dur) => {
        const d = new Date(startDate);
        const durStr = (dur || '').toString().toLowerCase().trim();
        
        let num = 1;
        const match = durStr.match(/(\d+)/);
        if (match) {
          num = parseInt(match[0], 10);
        } else if (!isNaN(parseFloat(durStr))) {
          num = parseFloat(durStr);
        }
        
        if (num <= 0) num = 1;

        if (durStr.includes('day')) d.setDate(d.getDate() + num);
        else if (durStr.includes('week')) d.setDate(d.getDate() + (num * 7));
        else if (durStr.includes('year') || durStr.includes('yr')) d.setFullYear(d.getFullYear() + num);
        else d.setMonth(d.getMonth() + num); // Default to months

        return d;
      };

      const startDate = new Date();
      let subscriptionExpiryDate;
      if (isTrial && selectedPlan && chosenPricingOptionId) {
        subscriptionExpiryDate =
          resolveTrialEndDate(startDate, selectedPlan, chosenPricingOptionId) ||
          getExpiryDate(startDate, planDuration);
      } else {
        subscriptionExpiryDate = getExpiryDate(startDate, planDuration);
      }
      entity.onboardingPayment = {
        ...entity.onboardingPayment,
        status: 'completed',
        amount: 0,
        paidAt: startDate,
        plan: planName,
        planId: selectedPlan ? selectedPlan._id : undefined,
        pricingOptionId: chosenPricingOptionId || undefined,
        duration: planDuration,
        isTrial,
        exactExpiryDate: null,
        subscriptionStartDate: startDate,
        subscriptionExpiryDate,
      };
      await entity.save();
      invalidateEntityCache(entity._id);

      const User = require('../models/user');
      await User.findByIdAndUpdate(entity.owner || decoded.entityId, { isNewUser: false });

      const {
        syncEntitySubscriptionFromOnboarding,
      } = require('../services/entityOnboardingSubscriptionService');
      await syncEntitySubscriptionFromOnboarding(entity);

      return success(res, 200, 'Free plan activated successfully', {
        data: { isFree: true }
      });
    }

    const { isRazorpayAutoDebitSupported } = require('../services/subscriptionDateUtils');
    if (
      selectedPlan.billingType === 'recurring' &&
      chosenOption &&
      !isTrial &&
      onboardingFee > 0 &&
      isRazorpayAutoDebitSupported(selectedPlan.period, 'month')
    ) {
      const rpPlanId = chosenOption.razorpay_plan_id;
      if (!rpPlanId) {
        return error(
          res,
          400,
          'This recurring plan is not linked to Razorpay yet. Please ask your admin to re-save the plan.',
        );
      }

      await ActiveSubscription.updateMany(
        {
          subscriber: entity._id,
          subscriberType: 'Entity',
          status: 'pending_payment',
        },
        { status: 'expired' },
      );

      const pendingSub = await ActiveSubscription.create({
        plan: selectedPlan._id,
        pricingOptionId: chosenPricingOptionId || undefined,
        subscriber: entity._id,
        subscriberType: 'Entity',
        status: 'pending_payment',
        billingType: 'recurring',
        autoRenewEnabled: true,
      });

      const razorpaySubscription = await razorpayService.createSubscription(rpPlanId, {
        customer_notify: 1,
        total_count: 360,
        notes: {
          entityId: String(entity._id),
          workleisureSubscriptionId: String(pendingSub._id),
          purpose: 'entity_onboarding',
        },
      });

      pendingSub.paymentGatewaySubscriptionId = razorpaySubscription.id;
      pendingSub.razorpaySubscriptionStatus = razorpaySubscription.status;
      await pendingSub.save();

      entity.onboardingPayment = {
        ...entity.onboardingPayment,
        status: 'pending',
        orderId: undefined,
        amount: onboardingFee,
        plan: planName,
        planId: selectedPlan._id,
        pricingOptionId: chosenPricingOptionId || undefined,
        duration: planDuration,
        isTrial: false,
        exactExpiryDate: null,
        billingType: 'recurring',
        workleisureSubscriptionId: pendingSub._id,
        razorpaySubscriptionId: razorpaySubscription.id,
      };
      await entity.save();
      invalidateEntityCache(entity._id);

      return success(res, 200, 'Onboarding auto-renew subscription created', {
        data: {
          isFree: false,
          isRecurring: true,
          razorpaySubscriptionId: razorpaySubscription.id,
          subscriptionId: pendingSub._id,
          amount: onboardingFee,
        },
      });
    }

    const order = await razorpayService.createRazorpayOrder(onboardingFee, 'INR');

    entity.onboardingPayment = {
      ...entity.onboardingPayment,
      status: 'pending',
      orderId: order.id,
      amount: onboardingFee,
      plan: planName,
      planId: selectedPlan ? selectedPlan._id : undefined,
      pricingOptionId: chosenPricingOptionId || undefined,
      duration: planDuration,
      isTrial,
      exactExpiryDate: null,
      billingType: selectedPlan?.billingType === 'recurring' ? 'recurring' : 'one_time',
      workleisureSubscriptionId: undefined,
      razorpaySubscriptionId: undefined,
    };
    await entity.save();
    invalidateEntityCache(entity._id);

    success(res, 200, 'Onboarding payment order created', {
      data: {
        orderId: order.id,
        amount: onboardingFee,
        isFree: false,
        isRecurring: false,
      },
    });
  } catch (err) {
    logger.error('Error creating razorpay order via token: %O', err);
    return error(res, 500, 'Failed to create payment order');
  }
});

/**
 * @description Verify onboarding payment signature using a JWT token
 * @route POST /api/v1/entity/pay-onboarding/verify
 * @access Public
 */
exports.verifyOnboardingPaymentViaToken = asyncErrorHandler(async (req, res) => {
  const { token, orderId, paymentId, signature, razorpay_subscription_id } = req.body;
  
  if (!token) return error(res, 400, 'Token is required');
  if (!paymentId || !signature) return error(res, 400, 'Payment details missing');

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.purpose !== 'onboarding_payment') {
      return error(res, 400, 'Invalid token purpose');
    }
  } catch (err) {
    return error(res, 401, 'Invalid or expired token');
  }

  const entity = await Entity.findById(decoded.entityId).populate('owner');
  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  const {
    finalizeOnboardingPayment,
    finalizeRecurringOnboardingPayment,
  } = require('../services/onboardingFinalizationService');

  try {
    if (
      entity.onboardingPayment?.billingType === 'recurring' &&
      entity.onboardingPayment?.workleisureSubscriptionId
    ) {
      const recurringResult = await finalizeRecurringOnboardingPayment(entity, {
        paymentId,
        razorpay_subscription_id,
        signature,
      });
      if (!recurringResult.success) {
        return error(res, 400, recurringResult.reason || 'Recurring payment verification failed');
      }
      return success(res, 200, 'Onboarding subscription activated successfully', {
        entityId: recurringResult.entity._id,
        paymentStatus: 'completed',
        autoRenewEnabled: true,
      });
    }

    if (!orderId) {
      return error(res, 400, 'Order id is required for one-time onboarding payment');
    }

    const result = await finalizeOnboardingPayment(orderId, {
      paymentId,
      signature,
      skipSignatureValidation: false
    });

    if (result.success) {
      return success(res, 200, 'Onboarding payment verified successfully', {
        entityId: result.entity._id,
        paymentStatus: 'completed',
        paidAt: result.entity.onboardingPayment?.paidAt,
      });
    } else {
      return error(res, 400, result.reason || 'Payment verification failed');
    }
  } catch (err) {
    logger.error('Error verifying payment via token: %O', err);
    return error(res, 500, 'Internal server error during verification');
  }
});

