const Table = require("../models/tables");
const Entity = require("../models/restaurant");
const Booking = require("../models/booking");

// Add multiple Tables
exports.addMultipleTablesForRest = async (req, res) => {
  try {
    const entity_id = req.user.entity_id;
    const tables = req.body.tables; // Expecting an array of table objects
    const entity = await Entity.findById(entity_id);
    if (!entity) {
      return res.status(404).json({ error: "Entity not found" });
    }
    if (!tables || !Array.isArray(tables) || tables.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please provide an array of tables.",
      });
    }
    const savedTables = [];
    for (const tableData of tables) {
      const { table_no, occupancy, available_seats, isAvailable } = tableData;
      if (!table_no || !occupancy) {
        return res.status(400).json({
          success: false,
          message:
            "Each table must include Table Number and Size of the table.",
        });
      }
      const newTable = new Table({
        table_no,
        occupancy,
        available_seats: available_seats || occupancy,
        isAvailable: isAvailable !== undefined ? isAvailable : true,
        entity: entity_id,
      });
      const savedTable = await newTable.save();
      savedTables.push(savedTable._id);
    }
    entity.tables.push(...savedTables);
    await entity.save();
    res.status(201).json({
      success: true,
      message: "Tables added successfully!",
      data: savedTables,
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: "Error adding tables",
      error: err.message,
    });
  }
};

exports.getTables = async function (req, res) {
  try {
    const tables = await Table.find();
    res.status(200).json({
      success: true,
      msg: "Fetched all the tables",
      data: tables,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      msg: "Server Error",
      error: error.message,
    });
  }
};

exports.getTablesByEntity = async (req, res) => {
  try {
    const entityId = req.user.entity_id;
    if (!entityId) {
      return res.status(400).json({
        success: false,
        message: "Entity ID is missing",
      });
    }
    const tables = await Table.find({ entity: entityId })
      .populate("entity", "name")
      .exec();
    if (tables.length === 0) {
      return res.status(200).json({
        success: true,
        count: 0,
        data: [],
        message: "No tables found for the specified entity.",
      });
    }
    res.status(200).json({
      success: true,
      count: tables.length,
      data: tables,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error fetching tables",
      error: error.message,
    });
  }
};

exports.getTableByNumber = async (req, res) => {
  try {
    const { tableNumber } = req.query;
    if (!tableNumber) {
      return res.status(400).json({
        success: false,
        message: "Please provide a table number for the search",
      });
    }
    const entityId = req.entityId;
    const table = await Table.findOne({ tableNumber, entityId });
    if (!table) {
      return res.status(404).json({
        success: false,
        message: `Table with number ${tableNumber} not found`,
      });
    }
    res.status(200).json({
      success: true,
      data: table,
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: "Error fetching table by number",
      error: err.message,
    });
  }
};

exports.updatsTableForRestaurat = async (req, res) => {
  try {
    const { tableId }  = req.params;
    const updates = req.body;
    const updatedTable = await Table.findByIdAndUpdate(tableId, updates, {
      new: true,
    });
    if (!updatedTable) {
      return res
        .status(404)
        .json({ success: false, message: "Table not found" });
    }
    res.status(200).json({
      success: true,
      message: "Table updated successfully",
      data: updatedTable,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error updating the table",
      error: error.message,
    });
  }
};

exports.deleteTableById = async (req, res) => {
  try {
    const { tableId } = req.params;
    const bookingExists = await Booking.exists({ table: tableId });
    if (bookingExists) {
      return res.status(400).json({
        success: false,
        message: "Can not delete this table as it has attached bookings.",
      });
    }
    const deletedTable = await Table.findByIdAndDelete(tableId);
    if (!deletedTable) {
      return res
        .status(404)
        .json({ success: false, message: "Table not found" });
    }
    res.status(200).json({
      success: true,
      message: "Table deleted successfully",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error deleting the table",
      error: error.message,
    });
  }
};

// CURD operations for a Single tables of a rest
exports.addTableForRest = async (req, res) => {
  try {
    const { table_no, occupancy, available_seats, isAvailable } = req.body;
    const entity_id = req.user.entity_id;
    if (!table_no || !occupancy) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Table Number and Occupancy are required.",
        });
    }
    const entity = await Entity.findById(entity_id);
    if (!entity) {
      res.status(404).json({ success: false, message: "Restaurnat not found" });
    }
    const newTable = new Table({
      table_no,
      occupancy,
      available_seats: available_seats || occupancy,
      isAvailable: isAvailable !== undefined ? isAvailable : true,
      entity: entity_id,
    });
    const savedTable = await newTable.save();
    entity.tables.push(savedTable._id);
    await entity.save();
    res.status(201).json({
      success: true,
      message: `Table ${table_no} added to the Entity.`,
      data: savedTable,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: `Sever Error`,
      error: error.message,
    });
  }
};
