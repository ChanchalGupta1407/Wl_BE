const Feedback = require('../models/feedback');
const Entity = require('../models/restaurant');
const Reply = require("../models/reply")


exports.submitFeedback = async (req, res) => {
    const { userId, entityId, feedbackText, rating } = req.body;
    try {
        const feedback = new Feedback({
            userId,
            entityId,
            feedbackText,
            rating
        });
        await feedback.save()
        // const entity = await Entity.findById(entityId);
        // await entity.updateRating(rating);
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


exports.getFeedbackForEntity = async (req, res) => {
    const { entityId } = req.params;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    try {
        const feedback = await Feedback.find({ entityId })
            .populate("userId")
            .populate('entityId')
            .limit(limit)
            .skip((page - 1) * limit);
        const totalFeedback = await Feedback.countDocuments({ entityId });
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
    const { entityId } = req.params;
    try {
        const entity = await Entity.findById(entityId).select('feedbackCount averageRating');
        res.status(200).json({
            feedbackCount: entity.feedbackCount,
            averageRating: entity.averageRating
        });
    } catch (error) {
        res.status(500).json({ error: 'Error retrieving entity summary' });
    }
}

exports.addEntity = async(req, res) => {
    try {
        const { name, address, rating, feedbackCount } = req.body;
        const newEntity = new Entity({
          name,
          address,
          rating,
          feedbackCount
        });
        const savedEntity = await newEntity.save();
        res.status(201).json(savedEntity);
      } catch (error) {
        res.status(500).json({ message: error.message });
      }
}