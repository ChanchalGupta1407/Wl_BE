const mongoose = require('mongoose');
const replySchema = new mongoose.Schema({
  feedbackId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Feedback',
    required: true,
  },
  replyText: {
    type: String,
    required: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

replySchema.index({ feedbackId: 1, createdAt: -1 });

const Reply = mongoose.model('Reply', replySchema);
module.exports = Reply;
