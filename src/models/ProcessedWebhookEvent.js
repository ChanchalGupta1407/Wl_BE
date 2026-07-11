const mongoose = require('mongoose');

const processedWebhookEventSchema = new mongoose.Schema({
  eventId: { 
    type: String, 
    required: true, 
    unique: true 
  },
  eventType: { 
    type: String 
  },
  processedAt: { 
    type: Date, 
    default: Date.now, 
    expires: 2592000 // Automatically delete documents after 30 days (2592000 seconds)
  }
});

module.exports = mongoose.model('ProcessedWebhookEvent', processedWebhookEventSchema);
