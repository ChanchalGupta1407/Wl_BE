const User = require("../models/User");
const Booking = require("../models/booking");
const Entity = require("../models/restaurant");
const Customer = require("../models/customer");

exports.getDashboardData = async (req, res) => {
  try {
    const {user_id, restautant_id } = req.user;
    
    const user = await User.findById(user_id);

    if (user.role == "admin") {
      const totalCustomersVisited = await Customer.countDocuments();
      const totalEntityOnboarded = await Entity.countDocuments();
      const activeEntity = await Entity.countDocuments({
        activity_status: "Active",
      });
      const deactiveEntity = await Entity.countDocuments({
        activity_status: "Deactive",
      });
      const totalBookings = await Booking.countDocuments();
      const totalVisitorsToday = await Customer.countDocuments({
        visiting_date: { $gte: new Date().setHours(0, 0, 0, 0) },
      }); 

      res.status(200).json({
        success: true,
        message: "Fetched Dashboard data for admin",
        body: {
          total_customers_visited: totalCustomersVisited,
          total_entity_onboarded: totalEntityOnboarded,
          active_entity: activeEntity,
          deactive_entity: deactiveEntity,
          total_visitors_today: totalVisitorsToday,
          total_bookings: totalBookings,
        },
      });

    } else if (user.role == "referral_partner") {
      const totalEntity = await Entity.countDocuments({
        referredBy: user_id
      });
      const totalApprovedEntity = await Entity.countDocuments({
        referredBy: user_id,
        audit_status: 'approved'
      });
      const totalrejectedEntity = await Entity.countDocuments({
        referredBy: user_id,
        audit_status: 'rejected'
      });

      res.status(200).json({
        success: true,
        msg: "Fetched Dashboard Data for Referral Partner",
        body: {
          total_resturants: totalEntity,
          total_approved_entity: totalApprovedEntity,
          total_rejected_entity: totalrejectedEntity,
        },
      });

    } else if (user.role == "entity_manager") {
      const totalBookings = await Booking.countDocuments({ entity: restautant_id });
      const approvedBookings = await Booking.countDocuments({
        entity: restautant_id,
        reservaton_status: 'ACCEPTED'
      });
      const rejectedBookings = await Booking.countDocuments({
        entity: restautant_id,
        reservaton_status: 'REJECTED'
      });

      res.status(200).json({
        success: true,
        msg: "Fetched Dashboard Data for Entity Manager",
        body: {
          total_bookings: totalBookings,
          total_approved_bookings: approvedBookings,
          total_rejected_reseravtions: rejectedBookings,
        },
      });
    }
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Sever Error in fetching data",
      error: error.message,
    });
  }
};
