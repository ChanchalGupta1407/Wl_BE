const Table = require("../models/tables");

exports.addData = async (req, res) => {
    try {
        const newTable = new Table(req.body);
        await newTable.save();
        res.json(newTable);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
}

exports.getAllTables = async (req, res) => {
    try {
        const tables = await Table.find()
            .populate('restaurantId', 'name')
            .populate('reservationsId', 'status')
            .exec();

        res.status(200).json({
            success: true,
            count: tables.length,
            data: tables
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Error fetching tables',
            error: error.message
        });
    }
}

exports.getTableById = async (req, res) => {
    try {
        const table = await Table.findById(req.params.id)
            .populate('restaurantId', 'name')
            .populate('reservationsId', 'status');

        if (!table) {
            return res.status(404).json({
                success: false,
                message: 'Table not found'
            });
        }

        res.status(200).json({
            success: true,
            data: table
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Error fetching the table',
            error: error.message
        });
    }
}

exports.updateTableById = async(req, res) => {
    try {
        const updatedTable = await Table.findByIdAndUpdate(req.params.id, req.body, {
            new: true
    });

    if (!updatedTable) {
        return res.status(404).json({
            success: false,
            message: 'Table not found'
        });
    }

    res.status(200).json({
        success: true,
        message: 'Table updated successfully',
        data: updatedTable
    });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Error updating the table',
            error: error.message
        });
    }
}

exports.deleteTableById = async (req, res) => {
    try {
        
        const deletedTable = await Table.findByIdAndDelete(req.params.id);

        
        if (!deletedTable) {
            return res.status(404).json({
                success: false,
                message: 'Table not found'
            });
        }

        
        res.status(200).json({
            success: true,
            message: 'Table deleted successfully'
        });
    } catch (error) {
        
        res.status(500).json({
            success: false,
            message: 'Error deleting the table',
            error: error.message
        });
    }
};