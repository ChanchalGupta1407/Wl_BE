// Load event bus
const eventBus = require('./eventBus');

// Load listeners
require('./listeners/loyaltyListener');
require('./listeners/notificationListener');
require('./listeners/agendaListener');

module.exports = eventBus;
