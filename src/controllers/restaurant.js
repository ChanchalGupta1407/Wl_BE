const Restaurant = require("../models/restaurant");
const User = require("../models/User");

exports.addRestaurat = async function (req, res) {
    try {
        const { role, user_id } = req.user;
        const { name, email, address, contact_no, opening_time, closing_time, status, amenities, spacetypes, tables, reservations, customers, images, referredBy} = req.body;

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
            images,
            referredBy
        })

        if (!name || !email ) {
            return res.status(400).json({
                success: false,
                msg: "All required fields (name, email) must be provided.",
            });
        }

        if (role === "referral_partner") {
            newRestaurant.referredBy = user_id;
        } else if (role === "restaurant_manager") {
            newRestaurant.owner = user_id;
        } else {
            return res.status(403).json({
                success: false,
                msg: "Unauthorized access. Role not supported.",
            });
        }

        await newRestaurant.save();
        
        if (role === "referral_partner" && role === "restaurant_manager") {
            return res.status(201).json({
                success: true,
                msg: "Entity registered successfully by referral partner",
                data: {
                    restaurant_id: newRestaurant._id,
                    name: newRestaurant.name,
                    email: newRestaurant.email,
                    address: newRestaurant.address,
                    opening_time: newRestaurant.opening_time,
                    closing_time: newRestaurant.closing_time,
                    status: newRestaurant.status,
                    activity_status: newRestaurant.activity_status || "Deactive",
                    audit_status: newRestaurant.audit_status || "Pending", 
                    amenities: newRestaurant.amenities,
                    spacetypes: newRestaurant.spacetypes,
                    images: newRestaurant.images,
                    referredBy: newRestaurant.referredBy,
                },
            });
        }
                
        res.status(201).json({
            success: true,
            msg: "Restaurant added successfully",
            data: newRestaurant
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            msg: 'Server Error',
            error: error.message
        });
    }
}

exports.getRestaurants = async function(req, res) {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.skip) || 10;
        const skip = (page - 1) * limit;
        const { fromDate, toDate, restaurant_name } = req.query;

        const { role, user_id } = req.user;

        const query = {};

        if (role === "referral_partner") {
            query.referredBy = user_id;
        } else if (role === "restaurant_manager") {
            query.owner = user_id;
        }  else if (role === "admin") {
            // No restrictions for admin; fetch all restaurants
        } else {
            return res.status(403).json({
                success: false,
                msg: "Unauthorized access. Role not supported.",
            });
        }

        if (fromDate && toDate) {
            query.createdAt = {
                $gte: new Date(fromDate),
                $lte: new Date(toDate),
            };
        } else if (fromDate) {
            query.createdAt = { $gte: new Date(fromDate) };
        } else if (toDate) {
            query.createdAt = { $lte: new Date(toDate) };
        }

        if (restaurant_name) {
            query.name = { $regex: restaurant_name, $options: "i" };  
        }

        const totalDocuments = await Restaurant.countDocuments(query);
        const totalPages = Math.ceil(totalDocuments / limit);

        const restaurants = await Restaurant.find(query)
        .populate("amenities")
        .populate("spacetypes")
        .populate("tables")
        .populate("reservations")
        .populate("submitted_at", "createdAt")
        .skip(skip)
        .limit(limit);

        const formattedRestaurants = restaurants.map(restaurant => {
            const baseResponse = {
                restaurant_id: restaurant._id,
                name: restaurant.name,
                email: restaurant.email,
                contact_no: restaurant.contact_no,
                address: restaurant.address,
                images: restaurant.images,
                opening_time: restaurant.opening_time,
                closing_time: restaurant.closing_time,
                status: restaurant.status,
                amenities: restaurant.amenities.map(amenity => amenity.name),
                spacetypes: restaurant.spacetypes.map(spacetype => spacetype.name),
                Submitted_at: restaurant.submitted_at?.createdAt || null,
                referredBy: restaurant.referredBy,
                referredOn: restaurant.createdAt
            }
            if (role === "referral_partner") {
                return {
                    ...baseResponse,
                    activity_status: restaurant.activity_status, 
                    audit_status: restaurant.audit_status
                };
            }

            return baseResponse;
        });

        res.status(200).json({
            success: true,
            msg: `Restaurants fetched successfully for ${role}`,
            data: formattedRestaurants,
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
        const restaurant_id = req.user.restaurant_id || req.params.restaurant_id;
        const restaurant = await Restaurant.findById( restaurant_id )
        .populate("amenities")
        .populate("spacetypes")
        .populate("tables")
        .populate("reservations")
        .populate("owner");

        const baseResponse = {
            restaurant_id: restaurant._id,
            name: restaurant.name,
            email: restaurant.email,
            contact_no: restaurant.contact_no,
            address: restaurant.address,
            images: restaurant.images,
            opening_time: restaurant.opening_time,
            closing_time: restaurant.closing_time,
            status: restaurant.status,
            amenities: restaurant.amenities.map(amenity => amenity.name),
            spacetypes: restaurant.spacetypes.map(spacetype => spacetype.name),
            Submitted_at: restaurant.submitted_at?.createdAt || null,
            referredBy: restaurant.referredBy,
            referredOn: restaurant.createdAt,
        };

        if (req.user.role === "referral_partner") {
            baseResponse.activity_status = restaurant.activity_status;
            baseResponse.audit_status = restaurant.audit_status;
        }

        res.status(200).json({
            success: true,
            msg: "Restaurant fetched",
            data: baseResponse,
        });
        
    } catch (error) {
        res.status(500).json({
            success: false,
            msg: "server error",
            error: error.message
        })
    }
}

exports.updateRestaurantById = async function(req, res) {
    try {
        const id = req.user.restaurant_id || req.params.restaurant_id;
        console.log(id);
        let updateData = { ...req.body };
        if (req.body.hasOwnProperty('isNewUser')) {
            const restaurant = await Restaurant.findById(id);
            if (!restaurant) {
                return res.status(404).json({ message: "Restaurant not found." });
            }
            await User.findByIdAndUpdate(
                restaurant.owner,
                { $set: { isNewUser: req.body.isNewUser } },
                { new: true }
            );
            delete updateData.isNewUser;
        }
        if (Object.keys(updateData).length > 0) {
            await Restaurant.findByIdAndUpdate(
                id,
                { $set: updateData },
                { new: true, runValidators: true }
            );
        }
        const updatedRestaurant = await Restaurant.findById(id)
            .populate('owner')
            .populate('tables')
            .populate('reservations')
            .populate('customers');

        if (!updatedRestaurant) {
            return res.status(404).json({ message: "Restaurant not found." });
        }
        return res.status(200).json({
            success: true,
            msg: "Restaurant Updated Successfully",
            data: updatedRestaurant
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            msg: "Server Error",
            error: error.message
        });
    }
}