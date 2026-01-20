const admin = require('firebase-admin');
const serviceAccount = require('./workleisure-99818-2e06935f7fb0.json');

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

module.exports = admin;
