const winston = require('winston');

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info', // Default logging level
  format: winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.errors({ stack: true }), // Log stack traces for errors
    winston.format.splat(), // Support string interpolation
    winston.format.json(), // Use JSON format by default (good for prod/parsing)
  ),
  transports: [
    // We will add the console transport based on the environment
  ],
});

// Configure console logging
if (process.env.NODE_ENV === 'test') {
  // Ultra-clean logging for tests to avoid messing up TAP/Spec reporters
  logger.add(
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.printf(({ level, message, timestamp, ...metadata }) => {
          let msg = `[${level}] ${message}`;
          if (Object.keys(metadata).length > 0 && !Array.isArray(metadata)) {
            msg += ` ${JSON.stringify(metadata)}`;
          }
          return msg;
        }),
      ),
    })
  );
} else if (process.env.NODE_ENV !== 'production') {
  logger.add(
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      ),
    }),
  );
} else {
  // Production default
  logger.add(new winston.transports.Console());
}

module.exports = logger;

