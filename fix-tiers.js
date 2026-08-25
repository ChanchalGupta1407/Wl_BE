const mongoose = require('mongoose');
mongoose.connect('mongodb+srv://abhimanyu_db_user:kZrT2elrrc509UWE@development.wjidldk.mongodb.net/dev_wl?retryWrites=true&w=majority').then(async () => {
  const db = mongoose.connection.collection('plans');
  await db.updateOne({name: 'VIP - Day Pass'}, {$set: {tier: 3}});
  await db.updateOne({name: 'Premium - Day Pass'}, {$set: {tier: 2}});
  console.log('Fixed DB tiers!');
  process.exit(0);
}).catch(e => {
  console.error(e);
  process.exit(1);
});
