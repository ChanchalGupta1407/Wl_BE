const Restaurant = require("../models/restaurant");

exports.addRestaurat = async function (req, res) {
    try {
        const { name, email, address, contact_no, opening_time, closing_time, status, amenities, spacetypes, tables } = req.body;

        const newRestaurant = new Restaurant({
            name,
            email,
            address,
            contact_no,
            date: new Date,
            opening_time: new Date(opening_time),
            closing_time: new Date(closing_time),
            status,
            amenities,
            spacetypes,
            tables
        })

        await newRestaurant.save();

        res.status(201).json({
            success: true,
            msg: "Restaurant added successfully",
            data: newRestaurant
        })
    } catch (error) {
        res.status(500).json({
            success: false,
            msg: 'Server Error',
            error: error.message
        })
    }
}

exports.getRestaurants = async function(req, res) {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.skip) || 5;

        const skip = (page - 1) * limit;

        const totalDocuments = await Restaurant.countDocuments();


        const restaurants = await Restaurant.find()
        .populate("amenities")
        .populate("spacetypes")
        .populate("tables")
        .skip(skip)
        .limit(limit);

        const totalPages = Math.ceil(totalDocuments / limit);


        res.status(200).json({
            success: true,
            msg: "Restaurants fetched successfully",
            data: restaurants,
            totalDocuments,  
            totalPages,      
            currentPage: page, 
            reservationsPerPage: limit  
        })
    } catch (error) {
        res.status(500).json({
            success: false,
            msg: "Server Side Error",
            error: error.message
        })
    }
}