const { Agenda } = require('agenda');
const { MongoBackend } = require('@agendajs/mongo-backend');
const logger = require('../utils/logger');

const dbUrl = process.env.DB_URL;

if (!dbUrl) {
  logger.error('[Agenda] DB_URL is not defined in environment variables.');
  process.exit(1);
}

const agenda = new Agenda({
  backend: new MongoBackend({
    address: dbUrl,
    collection: 'agendaJobs',
  }),
  processEvery: '5 seconds', // Agenda's polling interval for due jobs
  maxConcurrency: 20,
  defaultConcurrency: 5,
  defaultLockLimit: 5,
});

agenda.on('ready', () => {
  logger.info('[Agenda] Connected to MongoDB and ready to process jobs.');
});

agenda.on('error', (err) => {
  logger.error('[Agenda] Connection error:', err);
});

agenda.on('fail', (err, job) => {
  logger.error(`[Agenda] Job ${job.attrs.name} failed with error: ${err.message}`);
});

module.exports = agenda;
