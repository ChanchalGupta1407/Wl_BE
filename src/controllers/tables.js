const Table = require('../models/tables');
const Entity = require('../models/entity');
const Booking = require('../models/booking');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { validateRequiredFields, isValidObjectId } = require('../utils/validationHelpers');

exports.addTables = asyncErrorHandler(async (req, res) => {
  const entity_id = req.user.entity_id;
  const tablesData = req.body.tables || [req.body]; // Handle single object or array

  if (!isValidObjectId(entity_id)) {
    return error(res, 400, 'Invalid Entity ID.');
  }

  const entity = await Entity.findById(entity_id);
  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  if (!Array.isArray(tablesData) || tablesData.length === 0) {
    return error(res, 400, 'Please provide table data.');
  }

  const savedTables = [];
  for (const tableData of tablesData) {
    const { table_no, occupancy, isAvailable } = tableData;
    const validationError = validateRequiredFields(tableData, ['table_no', 'occupancy']);
    if (validationError) {
      return error(res, 400, validationError);
    }
    const newTable = new Table({
      table_no,
      occupancy,
      isAvailable: isAvailable !== undefined ? isAvailable : true,
      entity: entity_id,
    });
    const savedTable = await newTable.save();
    savedTables.push(savedTable._id);
  }
  entity.tables.push(...savedTables);
  await entity.save();
  success(res, 201, 'Tables added successfully!', { data: savedTables });
});
exports.getTables = asyncErrorHandler(async function (req, res) {
  const { entity_id } = req.query;
  if (entity_id) {
    if (!isValidObjectId(entity_id)) {
      return error(res, 400, 'Invalid Entity ID.');
    }

    const tables = await Table.find({ entity: entity_id }).populate('entity', 'name').exec();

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

  const tables = await Table.find();
  return success(res, 200, 'Fetched all the tables', { data: tables });
});
exports.getTablesByEntity = asyncErrorHandler(async (req, res) => {
  const entityId = req.params.entity_id;
  if (!isValidObjectId(entityId)) {
    return error(res, 400, 'Invalid Entity ID.');
  }

  const tables = await Table.find({ entity: entityId }).populate('entity', 'name').exec();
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
exports.getTableByNumber = asyncErrorHandler(async (req, res) => {
  const { tableNumber } = req.query;
  if (!tableNumber) {
    return error(res, 400, 'Please provide a table number for the search');
  }
  const entityId = req.entityId;

  if (!isValidObjectId(entityId)) {
    return error(res, 400, 'Invalid Entity ID.');
  }

  const table = await Table.findOne({ tableNumber, entityId });
  if (!table) {
    return error(res, 404, `Table with number ${tableNumber} not found`);
  }
  success(res, 200, 'Table fetched successfully', { data: table });
});
exports.updateTableForRestaurant = asyncErrorHandler(async (req, res) => {
  const { tableId } = req.params;
  const updates = req.body;

  if (!isValidObjectId(tableId)) {
    return error(res, 400, 'Invalid Table ID.');
  }

  const updatedTable = await Table.findByIdAndUpdate(tableId, updates, {
    new: true,
  });
  if (!updatedTable) {
    return error(res, 404, 'Table not found');
  }
  success(res, 200, 'Table updated successfully', { data: updatedTable });
});
exports.deleteTableById = asyncErrorHandler(async (req, res) => {
  const { tableId } = req.params;

  if (!isValidObjectId(tableId)) {
    return error(res, 400, 'Invalid Table ID.');
  }

  const bookingExists = await Booking.exists({ table: tableId });
  if (bookingExists) {
    return error(res, 400, 'Can not delete this table as it has attached bookings.');
  }
  const deletedTable = await Table.findByIdAndDelete(tableId);
  if (!deletedTable) {
    return error(res, 404, 'Table not found');
  }
  success(res, 200, 'Table deleted successfully');
});
// Exports are already defined using exports.functionName
