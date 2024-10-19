const Restaurant = require("../models/restaurant");

exports.addRestaurat = async function (req, res) {
    try {
        const { name, email, address, contact_no, opening_time, closing_time, status, amenities, spacetypes, tables, reservations, customers, images} = req.body;

        console.log(req.body);
        const newRestaurant = new Restaurant({
            name,
            email,
            address,
            contact_no,
            date: new Date(),
            opening_time,
            closing_time,
            status,
            amenities,
            spacetypes,
            tables,
            reservations,
            customers,
            images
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
        const totalPages = Math.ceil(totalDocuments / limit);

        const restaurants = await Restaurant.find()
        .populate("amenities")
        .populate("spacetypes")
        .populate("tables")
        .populate("reservations")
        .skip(skip)
        .limit(limit);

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

exports.getRestaurantById = async function (req, res){
    try {
        const restaurant_id = req.user.restaurant_id;
        const restaurant = await Restaurant.findById( restaurant_id )
        .populate("amenities")
        .populate("spacetypes")
        .populate("tables")
        .populate("reservations")
        .populate("owner");

        res.status(200).json({
            success: true,
            msg: "Restaurant fetched",
            data: restaurant
        })
    } catch (error) {
        res.status(500).json({
            success: false,
            msg: "server error",
            error: error.message
        })
    }
}

exports.updateRestaurantById = async function(req, res){
    try {
        const { id } = req.user.restaurant_id;
        const updateDate = req.body;

        const updatedRestaurant = await Restaurant.findByIdAndUpdate(
            id,
            { $set: updateDate },
            { new: true, runValidators: true }
        );

        if(!updatedRestaurant){
            return res.status(404).json({ message: "Restaurant not found." });
        }

        res.status(200).json({
            success: true,
            msg: "Restaurant Updated Successfully",
            data: updatedRestaurant
        })
    } catch (error) {
        res.status(500).json({
            success: false,
            msg: "Server Error",
            error: error.message
        })
    }
}