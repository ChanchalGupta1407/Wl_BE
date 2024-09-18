const Reservation = require('../models/reservation');
const Subscription = require('../models/subscription');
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
        const { planName, price, duration, benefits, createdAt } = req.body;

        const subscription = new Subscription({
            planName,
            price,
            duration,
            benefits,
            createdAt
        })

        await subscription.save();
        res.status(201).json(subscription);
    } catch (err) {
        res.status(500).json({ error: err.message })
    }
}