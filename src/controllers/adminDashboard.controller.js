const Reservation = require('../models/reservation');
const Restaurant = require('../models/restaurant');
const Customer = require('../models/customer');

exports.getDashboardData = async (req, res) => {
    try {
        const totalCustomersVisited = await Customer.countDocuments();
        const totalRestaurantsOnboarded = await Restaurant.countDocuments();
        const activeRestaurants = await Restaurant.countDocuments({ activity_status: 'Active' });
        const deactiveRestaurants = await Restaurant.countDocuments({ activity_status: 'Deactive' });
        const totalReservations = await Reservation.countDocuments();
        const totalVisitorsToday = await Customer.countDocuments({
            visiting_date: { $gte: new Date().setHours(0, 0, 0, 0) }  
        })
        res.status(200).json({
            success: true,
            message: "Fetched Dashboard data",
            body: {
                total_customers_visited: totalCustomersVisited,
                total_restaurants_onboarded: totalRestaurantsOnboarded,
                active_restaurants: activeRestaurants,
                deactive_restaurants: deactiveRestaurants,
                total_visitors_today: totalVisitorsToday,
                total_reservations: totalReservations
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Sever Error in fetching data",
            error: error.message
        })
    }
}