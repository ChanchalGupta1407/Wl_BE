const Entity = require("../models/restaurant");
const User = require("../models/User");

exports.addEntity = async function (req, res) {
    try {
        const { role, user_id } = req.user;
        const { name, email, address, contact_no, opening_time, closing_time, status, amenities, spacetypes, tables, bookings, customers, images, referredBy} = req.body;

        const newEntity = new Entity({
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
            bookings,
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
            newEntity.referredBy = user_id;
        } else if (role === "entity_manager") {
            newEntity.owner = user_id;
        } else {
            return res.status(403).json({
                success: false,
                msg: "Unauthorized access. Role not supported.",
            });
        }

        await newEntity.save();
        
        const roleSpecificMessage =
            role === "referral_partner"
                ? "Entity registered successfully by referral partner."
                : "Entity added successfully by entity manager.";
                
        res.status(201).json({
            success: true,
            msg: roleSpecificMessage,
            data: {
                entity_id: newEntity._id,
                name: newEntity.name,
                email: newEntity.email,
                address: newEntity.address,
                opening_time: newEntity.opening_time,
                closing_time: newEntity.closing_time,
                status: newEntity.status,
                activity_status: newEntity.activity_status || "Deactive",
                audit_status: newEntity.audit_status || "Pending",
                amenities: newEntity.amenities,
                spacetypes: newEntity.spacetypes,
                images: newEntity.images,
                referredBy: newEntity.referredBy,
            },
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            msg: 'Server Error',
            error: error.message
        });
    }
}

exports.getEntity = async function(req, res) {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.skip) || 10;
        const skip = (page - 1) * limit;
        const { fromDate, toDate, entity_name } = req.query;

        const { role, user_id } = req.user;

        const query = {};

        if (role === "referral_partner") {
            query.referredBy = user_id;
        } else if (role === "entity_manager") {
            query.owner = user_id;
        }  else if (role === "admin") {
            // No restrictions for admin; fetch all entity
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

        if (entity_name) {
            query.name = { $regex: entity_name, $options: "i" };  
        }

        const totalDocuments = await Entity.countDocuments(query);
        const totalPages = Math.ceil(totalDocuments / limit);

        const entity = await Entity.find(query)
        .populate("amenities")
        .populate("spacetypes")
        .populate("tables")
        .populate("bookings")
        .populate("submitted_at", "createdAt")
        .skip(skip)
        .limit(limit);

        const formattedEntity = entity.map(entity => {
            const baseResponse = {
                entity_id: entity._id,
                name: entity.name,
                email: entity.email,
                contact_no: entity.contact_no,
                address: entity.address,
                images: entity.images,
                opening_time: entity.opening_time,
                closing_time: entity.closing_time,
                status: entity.status,
                amenities: entity.amenities.map(amenity => amenity._id),
                spacetypes: entity.spacetypes.map(spacetype => spacetype._id),
                Submitted_at: entity.submitted_at?.createdAt || null,
                referredBy: entity.referredBy,
                referredOn: entity.createdAt
            }
            if (role === "referral_partner") {
                return {
                    ...baseResponse,
                    activity_status: entity.activity_status, 
                    audit_status: entity.audit_status
                };
            }

            return baseResponse;
        });

        res.status(200).json({
            success: true,
            msg: `Entity fetched successfully for ${role}`,
            data: formattedEntity,
            totalDocuments,  
            totalPages,      
            currentPage: page, 
            bookingsPerPage: limit  
        })
    } catch (error) {
        res.status(500).json({
            success: false,
            msg: "Server Side Error",
            error: error.message
        })
    }
}

exports.getEntityById = async function (req, res){
    try {
        const entity_id = req.user.entity_id || req.params.entity_id;
        const entity = await Entity.findById( entity_id )
        .populate("amenities")
        .populate("spacetypes")
        .populate("tables")
        .populate("bookings")
        .populate("owner");

        const baseResponse = {
            entity_id: entity._id,
            name: entity.name,
            email: entity.email,
            contact_no: entity.contact_no,
            address: entity.address,
            images: entity.images,
            opening_time: entity.opening_time,
            closing_time: entity.closing_time,
            status: entity.status,
            amenities: entity.amenities,
            spacetypes: entity.spacetypes,
            Submitted_at: entity.submitted_at?.createdAt || null,
            referredBy: entity.referredBy,
            referredOn: entity.createdAt,
        };

        if (req.user.role === "referral_partner") {
            baseResponse.activity_status = entity.activity_status;
            baseResponse.audit_status = entity.audit_status;
        }

        res.status(200).json({
            success: true,
            msg: "Entity fetched",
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

exports.updateEntityById = async function(req, res) {
    try {
        const id = req.user.entity_id || req.params.entity_id;
        
        let updateData = { ...req.body };
        if (req.body.hasOwnProperty('isNewUser')) {
            const entity = await Entity.findById(id);
            if (!entity) {
                return res.status(404).json({ message: "Entity not found." });
            }
            await User.findByIdAndUpdate(
                entity.owner,
                { $set: { isNewUser: req.body.isNewUser } },
                { new: true }
            );
            delete updateData.isNewUser;
        }
        if (Object.keys(updateData).length > 0) {
            await Entity.findByIdAndUpdate(
                id,
                { $set: updateData },
                { new: true, runValidators: true }
            );
        }
        const updatedEntity = await Entity.findById(id)
            .populate('owner')
            .populate('tables')
            .populate('bookings')
            .populate('customers');

        if (!updatedEntity) {
            return res.status(404).json({ message: "Entity not found." });
        }
        return res.status(200).json({
            success: true,
            msg: "Entity Updated Successfully",
            data: updatedEntity
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            msg: "Server Error",
            error: error.message
        });
    }
}