const User = require("../models/User");
const Reservation = require("../models/reservation");
const Restaurant = require("../models/restaurant");
const Customer = require("../models/customer");

exports.getDashboardData = async (req, res) => {
  try {
    const {user_id, restautant_id } = req.user;
    console.log(user_id, restautant_id)
    const user = await User.findById(user_id);

    if (user.role == "admin") {
      const totalCustomersVisited = await Customer.countDocuments();
      const totalRestaurantsOnboarded = await Restaurant.countDocuments();
      const activeRestaurants = await Restaurant.countDocuments({
        activity_status: "Active",
      });
      const deactiveRestaurants = await Restaurant.countDocuments({
        activity_status: "Deactive",
      });
      const totalReservations = await Reservation.countDocuments();
      const totalVisitorsToday = await Customer.countDocuments({
        visiting_date: { $gte: new Date().setHours(0, 0, 0, 0) },
      }); 

      res.status(200).json({
        success: true,
        message: "Fetched Dashboard data",
        body: {
          total_customers_visited: totalCustomersVisited,
          total_restaurants_onboarded: totalRestaurantsOnboarded,
          active_restaurants: activeRestaurants,
          deactive_restaurants: deactiveRestaurants,
          total_visitors_today: totalVisitorsToday,
          total_reservations: totalReservations,
        },
      });

    } else if (user.role == "referral_partner") {
      const totalRestaurants = await Restaurant.countDocuments({
        referredBy: user_id
      });
      const totalApprovedRestaurants = await Restaurant.countDocuments({
        referredBy: user_id,
        [audit_status]: 'approved'
      });
      const totalrejectedRestaurants = await Restaurant.countDocuments({
        referredBy: user_id,
        [audit_status]: 'rejected'
      });

      res.status(200).json({
        success: true,
        msg: "Fetched Dashboard Data for Referral Partner",
        body: {
          total_resturants: totalRestaurants,
          total_approved_restaurants: totalApprovedRestaurants,
          total_rejected_restaurants: totalrejectedRestaurants,
        },
      });

    } else if (user.role == "restaurant_manager") {
      const totalReservations = await Reservation.countDocuments({ restaurant: restautant_id });
      const approvedReservations = await Reservation.countDocuments({
        restaurant: restautant_id,
        [reservaton_status]: 'ACCEPTED'
      });
      const rejectedReservations = await Reservation.countDocuments({
        restaurant: restautant_id,
        [reservaton_status]: 'REJECTED'
      });

      res.status(200).json({
        success: true,
        msg: "Fetched Dashboard Data for Restaurant Manager",
        body: {
          total_reservations: totalReservations,
          total_approved_reservations: approvedReservations,
          total_rejected_reseravtions: rejectedReservations,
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
