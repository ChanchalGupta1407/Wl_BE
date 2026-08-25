const { Agenda } = require('agenda');
const { MongoBackend } = require('@agendajs/mongo-backend');
const mongoose = require('mongoose');
const logger = require('../utils/logger');

let agendaInstance = null;

const createAgenda = () => {
  if (agendaInstance) return agendaInstance;

  if (mongoose.connection.readyState !== 1) {
    logger.error('[Agenda] Cannot initialize Agenda before Mongoose is connected.');
    process.exit(1);
  }

  // Reuse the Mongoose connection's underlying MongoDB database object!
  agendaInstance = new Agenda({
    backend: new MongoBackend({
      mongo: mongoose.connection.db,
      collection: 'agendaJobs',
    }),
    processEvery: '5 seconds',
    maxConcurrency: 20,
    defaultConcurrency: 5,
    defaultLockLimit: 5,
  });

  agendaInstance.on('ready', () => {
    logger.info('[Agenda] Connected to MongoDB and ready to process jobs.');
  });

  agendaInstance.on('error', (err) => {
    logger.error('[Agenda] Connection error:', err);
  });

  agendaInstance.on('fail', (err, job) => {
    logger.error(`[Agenda] Job ${job.attrs.name} failed with error: ${err.message}`);
  });

  return agendaInstance;
};

// Create a Proxy to lazily initialize Agenda when its properties are accessed
const agendaProxy = new Proxy({}, {
  get(target, prop) {
    if (prop === 'start' || prop === 'every' || prop === 'schedule' || prop === 'cancel' || prop === 'define' || prop === 'on' || prop === 'stop') {
      const instance = createAgenda();
      const value = instance[prop];
      if (typeof value === 'function') {
        return value.bind(instance);
      }
      return value;
    }
    // Return undefined for non-existing properties to avoid crashing on check
    if (agendaInstance) {
      return agendaInstance[prop];
    }
    return undefined;
  }
});

module.exports = agendaProxy;
