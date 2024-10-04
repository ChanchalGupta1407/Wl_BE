const Notification = require('../models/notification')
const Reservation = require('../models/reservation');


exports.triggeredNotifications = async (req, res) => {
    try {
        const { reservationId } = req.params;
        const { status } = req.body;

        const reservation = await Reservation.findByIdAndUpdate(
            reservationId,
            { status },
            { new: true }
        ).populate('userId');

        if(!reservation){
            return res.status(404).json({ message: 'Reservation not found'});
        }

        const notification = new Notificaion({
            reservationId: reservation._id,
            userId: reservation.userId._id,
            status,
            message: `Your reservation has been ${status}.`
        });

        await notification.save();

        res.status(200).json({ message: 'Reservation status updated & notification sent', reservation });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
}

exports.getNotifications = async (req, res) => {
    try {
        const { search , userId, page = 1, limit = 10 } = req.query;

        const query = {};

        if(userId){
            query.userId = userId;
        }

        if(search){
            query.message = { $regex: search, $options: '1'};
        }

        const options = {
            page: parseInt(page, 10),
            limit: parseInt(limit, 10)
        };

        const totalNotifications = await Notification.countDocuments(query);

        const notifications = await Notification.find(query, null, options);

        res.json({
            totalPages: Math.ceil(totalNotifications / options.limit),
            currentPage: options.page,
            totalItems: totalNotifications,
            notifications
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
}

exports.addNotifications = async (req, res) => {
    try {
        const { reservationId, userId, status, message } = req.body;

        const notification = new Notification({
            reservationId,
            userId,
            status,
            message
        })

        const savedNotification = await notification.save();
        if (!savedNotification) {
            return res.status(400).json({ message: "Notification validation failed" });
        }

        res.status(201).json(notification);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
}

exports.updateNotification = async(req, res) => {
    const { notificationId } = req.params;
    const { status, message } = req.body;

    try {
        
        const updatedNotification = await Notification.findByIdAndUpdate(
            notificationId,
            { status, message },
            { new: true }
        );

        if (!updatedNotification) {
            return res.status(404).json({ message: "Notification not found" });
        }

        res.status(200).json({
            message: "Notification updated successfully",
            notification: updatedNotification
        });
    } catch (error) {
        console.error("Error updating notification:", error);
        res.status(500).json({ message: "Server error", error });
    }
};

exports.deleteNotifications = async (req, res) => {
    const { notificationId } = req.params;

    try {
        
        const deletedNotification = await Notification.findByIdAndDelete(notificationId);

       
        if (!deletedNotification) {
            return res.status(404).json({ message: "Notification not found" });
        }

        
        res.status(200).json({
            message: "Notification deleted successfully",
            notification: deletedNotification
        });
    } catch (error) {
        console.error("Error deleting notification:", error);
        res.status(500).json({ message: "Server error", error });
    }
};
