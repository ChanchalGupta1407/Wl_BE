const Table = require("../models/tables");
const Restaurant = require("../models/restaurant");
const Reservation = require("../models/reservation");

// Add multiple Tables
exports.addMultipleTablesForRest = async (req, res) => {
  try {
    const restaurant_id = req.user.restaurant_id;
    const tables = req.body.tables; // Expecting an array of table objects
    const restaurant = await Restaurant.findById(restaurant_id);
    if (!restaurant) {
      return res.status(404).json({ error: "Restaurant not found" });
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
        restaurant: restaurant_id,
      });
      const savedTable = await newTable.save();
      savedTables.push(savedTable._id);
    }
    restaurant.tables.push(...savedTables);
    await restaurant.save();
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

exports.getTablesByRestaurant = async (req, res) => {
  try {
    const restaurantId = req.user.restaurant_id;
    if (!restaurantId) {
      return res.status(400).json({
        success: false,
        message: "Restaurant ID is missing",
      });
    }
    const tables = await Table.find({ restaurant: restaurantId })
      .populate("restaurant", "name")
      .exec();
    if (tables.length === 0) {
      return res.status(200).json({
        success: true,
        count: 0,
        data: [],
        message: "No tables found for the specified restaurant.",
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
    const restaurantId = req.restaurantId;
    const table = await Table.findOne({ tableNumber, restaurantId });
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
    const reservationExists = await Reservation.exists({ table: tableId });
    if (reservationExists) {
      return res.status(400).json({
        success: false,
        message: "Can not delete this table as it has attached reservations.",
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
    const restaurant_id = req.user.restaurant_id;
    if (!table_no || !occupancy) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Table Number and Occupancy are required.",
        });
    }
    const restaurant = await Restaurant.findById(restaurant_id);
    if (!restaurant) {
      res.status(404).json({ success: false, message: "Restaurnat not found" });
    }
    const newTable = new Table({
      table_no,
      occupancy,
      available_seats: available_seats || occupancy,
      isAvailable: isAvailable !== undefined ? isAvailable : true,
      restaurant: restaurant_id,
    });
    const savedTable = await newTable.save();
    restaurant.tables.push(savedTable._id);
    await restaurant.save();
    res.status(201).json({
      success: true,
      message: `Table ${table_no} added to the Restaurant.`,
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
