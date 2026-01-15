const swaggerJsdoc = require('swagger-jsdoc');
const generatedSchemas = require('./generated-swagger-schemas.json'); // Import the generated schemas

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Workleisure Restaurant Backend API Documentation',
      version: '1.0.0',
      description:
        'API documentation for the Workleisure Restaurant Management System backend.',
    },
    servers: [
      {
        url: 'http://localhost:3000/api',
        description: 'Local Development Server',
      },
      {
        url: 'https://dev.api.workleisure.com/api',
        description: 'Development Server',
      },
      {
        url: 'https://stage.api.workleisure.com/api',
        description: 'Staging Server',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
      schemas: {
        Error: {
          type: 'object',
          properties: {
            success: {
              type: 'boolean',
              example: false,
            },
            message: {
              type: 'string',
              example: 'Error message description',
            },
          },
        },
        ...generatedSchemas, // Spread the generated schemas here
      },
    },
    security: [
      {
        bearerAuth: [],
      },
    ],
  },
  // apis: ['./src/routes/ad*.js']
  apis: [
    './src/routes/admin.js',
    './src/routes/booking.js',
    './src/routes/common.js',
    // './src/routes/conversation.js',
    './src/routes/creditpoint.js',
    './src/routes/dashboard.js',
    './src/routes/entity.js',
    './src/routes/feedback.js',
    './src/routes/masterdata.js',
    './src/routes/menu.js',
    './src/routes/notificationPreferences.js',
    './src/routes/organisation.js',
    './src/routes/payment.js',
    './src/routes/plan.js',
    './src/routes/promoCodes.js',
    './src/routes/referral.js',
    './src/routes/subscription.js',
    './src/routes/tables.js',
    './src/routes/todayTimer.js',
    './src/routes/user.js',
    './src/routes/visitor.js',
    './src/routes/walletTransaction.js',
    './src/routes/webhook.js',
    './src/routes/auth.js'
  ], // Path to the API docs
};

const swaggerSpec = swaggerJsdoc(options);

module.exports = swaggerSpec;

