const Feedback = require('../models/feedback');
const Restaurant = require('../models/restaurant');
const Reply = require("../models/reply")


exports.submitFeedback = async (req, res) => {
    const { userId, restaurantId, feedbackText, rating } = req.body;
    try {
        const feedback = new Feedback({
            userId,
            restaurantId,
            feedbackText,
            rating
        });
        await feedback.save()
        // const restaurant = await Restaurant.findById(restaurantId);
        // await restaurant.updateRating(rating);
        res.status(201).json({ 
            success: true,
            message: 'Feedback Submitted Successfully', 
            feedback 
        });
    } catch (err) {
        res.status(500).json({ 
            success: false,
            message: "Server Error",
            error: err.message 
        });
    }
};


exports.getFeedbackForRestaurant = async (req, res) => {
    const { restaurantId } = req.params;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    try {
        const feedback = await Feedback.find({ restaurantId })
            .populate("userId")
            .populate('restaurantId')
            .limit(limit)
            .skip((page - 1) * limit);
        const totalFeedback = await Feedback.countDocuments({ restaurantId });
        res.status(200).json({ 
            success: true,
            msg: "Successfully fetched feedbacks",
            data: feedback,
            currentPage: page,
            totalPages: Math.ceil(totalFeedback / limit),
            totalFeedback
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            msg: "Sever error in Fetching Feedbacks",
            error: error.message 
        });
    }
}

exports.replyToFeedback = async (req, res) => {
    const { feedbackId } = req.params;
    const { replyText } = req.body;
    try {
        const reply = new Reply({ feedbackId, replyText });
        await reply.save();
        // const feedback = await Feedback.findById(feedbackId);
        // feedback.replies.push(reply);
        // await feedback.save();
        res.status(201).json({ 
            success: true,
            message: 'Reply added successfully',
            data: reply 
        });
    } catch (error) {
        res.status(500).json({ 
            success: false,
            message: "Server Error",
            error: error.message
        });
    }
}

exports.feedbackCountAndRating = async (req, res) => {
    const { restaurantId } = req.params;
    try {
        const restaurant = await Restaurant.findById(restaurantId).select('feedbackCount averageRating');
        res.status(200).json({
            feedbackCount: restaurant.feedbackCount,
            averageRating: restaurant.averageRating
        });
    } catch (error) {
        res.status(500).json({ error: 'Error retrieving restaurant summary' });
    }
}

exports.addRestaurant = async(req, res) => {
    try {
        const { name, address, rating, feedbackCount } = req.body;
        const newRestaurant = new Restaurant({
          name,
          address,
          rating,
          feedbackCount
        });
        const savedRestaurant = await newRestaurant.save();
        res.status(201).json(savedRestaurant);
      } catch (error) {
        res.status(500).json({ message: error.message });
      }
}