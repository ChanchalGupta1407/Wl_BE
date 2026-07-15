const mongoose = require('mongoose');

const agendaSettingsSchema = new mongoose.Schema({
  retentionDays: {
    type: Number,
    default: 7,
    min: 1,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

agendaSettingsSchema.pre('save', function (next) {
  this.updatedAt = Date.now();
  next();
});

module.exports = mongoose.model('AgendaSettings', agendaSettingsSchema);
