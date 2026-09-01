const Table = require('../models/tables');
const Entity = require('../models/entity');
const Booking = require('../models/booking');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { checkAndMarkOnboardingComplete } = require('../helper/onboardingHelper');
const { invalidateEntityCache } = require('../utils/cache');

exports.addTables = asyncErrorHandler(async (req, res) => {
  const entity_id = req.params.entityId;

  // Normalize payload
  const tablesData = Array.isArray(req.body.tables) ? req.body.tables : [req.body];

  // Entity ID is validated by middleware, just check if it exists
  const entity = await Entity.findById(entity_id);
  if (!entity) {
    return error(res, 404, 'Restaurant not found');
  }

  if (!tablesData.length) {
    return error(res, 400, 'Please provide table data');
  }

  const savedTables = [];

  for (let i = 0; i < tablesData.length; i++) {
    const { table_no, occupancy, isAvailable, spaceType, description, price } = tablesData[i];

    //VALIDATIONS
    if (!table_no || typeof table_no !== 'string' || !table_no.trim()) {
      return error(res, 400, `Table number is required at index ${i}`);
    }

    if (
      occupancy === undefined ||
      occupancy === null ||
      isNaN(Number(occupancy)) ||
      Number(occupancy) <= 0
    ) {
      return error(res, 400, `Occupancy must be a number greater than 0 at index ${i}`);
    }

    const newTable = new Table({
      table_no: table_no.trim(),
      occupancy: Number(occupancy),
      isAvailable: isAvailable !== undefined ? isAvailable : true,
      spaceType: spaceType || null,
      description: description ? description.trim() : '',
      price: price ? Number(price) : 0,
      entity: entity_id,
    });

    const savedTable = await newTable.save();
    savedTables.push(savedTable._id);
  }
  entity.tables.push(...savedTables);
  await entity.save();
  invalidateEntityCache(entity._id);
  await checkAndMarkOnboardingComplete(entity);

  return success(res, 201, 'Tables added successfully', {
    count: savedTables.length,
    data: savedTables,
  });
});

exports.getTables = asyncErrorHandler(async function (req, res) {
  const { entity_id } = req.query;

  if (entity_id) {
    const tables = await Table.find({ entity: entity_id })
      .populate('entity', 'name')
      .populate('spaceType', 'name')
      .exec();

    if (!tables || tables.length === 0) {
      return success(res, 200, 'No tables found for the specified entity.', {
        count: 0,
        data: [],
      });
    }

    return success(res, 200, 'Tables fetched successfully', {
      count: tables.length,
      data: tables,
    });
  }

  // If no entity_id is provided, return all tables
  const tables = await Table.find();
  return success(res, 200, 'Fetched all the tables', { data: tables });
});
exports.getTablesByEntity = asyncErrorHandler(async (req, res) => {
  const entityId = req.params.entityId;

  const tables = await Table.find({ entity: entityId })
    .populate('entity', 'name')
    .populate('spaceType', 'name')
    .exec();
  if (tables.length === 0) {
    return success(res, 200, 'No tables found for the specified entity.', {
      count: 0,
      data: [],
    });
  }
  success(res, 200, 'Tables fetched successfully', {
    count: tables.length,
    data: tables,
  });
});

/**
 * NEW: Get available tables for an entity considering current bookings
 * This endpoint checks table availability based on active bookings
 */
exports.getAvailableTables = asyncErrorHandler(async (req, res) => {
  const entityId = req.params.entityId;
  const { date, startTime, endTime, excludeBookingId, startDateIso, endDateIso } = req.query;

  // Get all tables for this entity
  // Use $ne: false so that tables created before the field existed are considered available
  const allTables = await Table.find({ entity: entityId, isAvailable: { $ne: false } }).populate(
    'spaceType',
    'name',
  );

  let queryStart, queryEnd;

  if (startDateIso && endDateIso) {
    queryStart = new Date(startDateIso);
    queryEnd = new Date(endDateIso);
  } else if (date && startTime && endTime) {
    // Legacy fallback, assume IST timezone (+05:30)
    queryStart = new Date(`${date}T${startTime}:00+05:30`);
    queryEnd = new Date(`${date}T${endTime}:00+05:30`);

    if (queryEnd <= queryStart) {
      queryEnd.setDate(queryEnd.getDate() + 1);
    }
  }

  if (!queryStart || !queryEnd || isNaN(queryStart.getTime()) || isNaN(queryEnd.getTime())) {
    // If no valid date/time provided, return all tables with isAvailable=true
    const totalSeats = allTables.reduce((sum, table) => sum + (table.occupancy || 0), 0);
    return success(res, 200, 'All available tables fetched', {
      availableTables: allTables,
      availableSeats: totalSeats,
      totalTables: allTables.length,
    });
  }

  const query = {
    entity_id: entityId,
    booking_status: { $in: ['CONFIRMED', 'ACTIVE'] },
    starts_at: { $lt: queryEnd },
    ends_at: { $gt: queryStart },
  };

  if (excludeBookingId) {
    query._id = { $ne: excludeBookingId };
  }

  // Find all confirmed/active bookings that overlap with the requested time range
  const bookedTables = await Booking.find(query).select('table_no');

  // Extract booked table IDs
  const bookedTableIds = new Set();
  bookedTables.forEach((booking) => {
    if (Array.isArray(booking.table_no)) {
      booking.table_no.forEach((tableId) => bookedTableIds.add(tableId.toString()));
    } else if (booking.table_no) {
      bookedTableIds.add(booking.table_no.toString());
    }
  });

  // Filter out booked tables
  const availableTables = allTables.filter((table) => !bookedTableIds.has(table._id.toString()));
  const availableSeats = availableTables.reduce((sum, table) => sum + (table.occupancy || 0), 0);

  return success(res, 200, 'Available tables fetched successfully', {
    availableTables,
    availableSeats,
    totalTables: availableTables.length,
    bookedTablesCount: bookedTableIds.size,
  });
});

exports.getTableByNumber = asyncErrorHandler(async (req, res) => {
  const { tableNumber } = req.query;
  if (!tableNumber) {
    return error(res, 400, 'Please provide a table number for the search');
  }
  const entityId = req.entityId;

  const table = await Table.findOne({ tableNumber, entityId });
  if (!table) {
    return error(res, 404, `Table with number ${tableNumber} not found`);
  }
  success(res, 200, 'Table fetched successfully', { data: table });
});
exports.updateTableForRestaurant = asyncErrorHandler(async (req, res) => {
  const { tableId } = req.params;
  const updates = req.body;

  const updatedTable = await Table.findByIdAndUpdate(tableId, updates, {
    new: true,
  });
  if (!updatedTable) {
    return error(res, 404, 'Table not found');
  }
  invalidateEntityCache(updatedTable.entity);
  success(res, 200, 'Table updated successfully', { data: updatedTable });
});
exports.deleteTableById = asyncErrorHandler(async (req, res) => {
  const { tableId } = req.params;

  const bookingExists = await Booking.exists({ table: tableId });
  if (bookingExists) {
    return error(res, 400, 'Can not delete this table as it has attached bookings.');
  }
  const deletedTable = await Table.findByIdAndDelete(tableId);
  if (!deletedTable) {
    return error(res, 404, 'Table not found');
  }
  invalidateEntityCache(deletedTable.entity);
  success(res, 200, 'Table deleted successfully');
});
// Exports are already defined using exports.functionName
