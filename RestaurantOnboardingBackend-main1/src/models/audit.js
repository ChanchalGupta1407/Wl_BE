const mongoose = require('mongoose');

const auditSchema = new mongoose.Schema({
    
    restaurant_id:{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Restaurant",
        required: true
    },
    actions: {
        type: String,
        enum: ['ONBOARD', 'ACTIVATE', 'DEACTIVATE', 'MODIFY'],
        required: true
    },
    action_details: {
        type: String,
        required: true
    },
    performed_by: {
        type: String,
        required: true
    }
},{timestamps: true})

const Audit = mongoose.model("Audit", auditSchema);
module.exports = Audit;