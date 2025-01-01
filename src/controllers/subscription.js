const Reservation = require('../models/reservation');
const Subscription = require('../models/subscription');
const User = require('../models/User');
const { subscribe } = require('../routes/audit');

exports.getSubscriptions = async(req, res) => {
    try {
        const subscriptions = await Subscription.find();
        res.status(200).json(subscriptions);
    } catch (err) {
        res.status(500).json({error: err.message})
    }
}

exports.getSubscriptionsById = async(req, res) => {
    try {
        const subscription = await Subscription.findById(req.params.id);

        if(!subscription) return res.status(404).json({ error: "Subscription not found" });

        res.status(200).json(subscription);
    } catch (err) {
        res.status(500).json({error: err.message})
    }
}

exports.addSubscription = async(req, res) => {
    try {
        const { planName, price, duration, benefits, createdAt, isRecommended } = req.body;

        const subscription = new Subscription({
            planName,
            price,
            duration,
            benefits,
            isRecommended
            // createdAt
        })

        await subscription.save();
        res.status(201).json(subscription);
    } catch (err) {
        res.status(500).json({ error: err.message })
    }
}

exports.optForSubscription = async (req, res) => {
    try {
        const { user_id, role } = req.user; 
        const { id } = req.params; 
        
        if (role !== "restaurant_manager" && role !== "referral_partner") {
            return res.status(403).json({
                success: false,
                msg: "Only restaurant managers and referral partners can opt for subscriptions.",
            });
        }
        
        if (!id) {
            return res.status(400).json({
                success: false,
                msg: "Subscription ID is required to subscribe.",
            });
        }

        const subscription = await Subscription.findById(id);
        if (!subscription) {
            return res.status(404).json({
                success: false,
                msg: "Subscription not found.",
            });
        }

        const updatedUser = await User.findByIdAndUpdate(
            user_id,
            { subscription: subscription._id },
            { new: true }
        );

        if (!updatedUser) {
            return res.status(404).json({
                success: false,
                msg: "User not found.",
            });
        }

        res.status(200).json({
            success: true,
            msg: "Subscription opted successfully.",
            data: {
                user_id: updatedUser._id,
                name: updatedUser.name,
                email: updatedUser.email,
                subscription: {
                    planId: subscription._id,
                    planName: subscription.planName,
                    price: subscription.price,
                    duration: subscription.duration,
                    benefits: subscription.benefits,
                },
            },
        });
    } catch (error) {
        console.error(error.message);
        res.status(500).json({
            success: false,
            msg: "Server error.",
            error: error.message,
        });
    }
};