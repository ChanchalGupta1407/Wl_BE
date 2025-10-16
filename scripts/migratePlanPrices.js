const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Plan = require('../src/models/plan');

dotenv.config({ path: './.env' });

const migratePlanPrices = async () => {
  try {
    await mongoose.connect(process.env.DB_URL, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    console.log('MongoDB connected for migration.');

    const plansToMigrate = await Plan.find({ $or: [{ minPrice: { $exists: true } }, { maxPrice: { $exists: true } }] });

    if (plansToMigrate.length === 0) {
      console.log('No plans found with minPrice or maxPrice. Migration not needed.');
      mongoose.disconnect();
      return;
    }

    console.log(`Found ${plansToMigrate.length} plans to migrate.`);

    for (const plan of plansToMigrate) {
      let newPlanPrice;
      if (plan.maxPrice !== undefined && plan.maxPrice !== null) {
        newPlanPrice = plan.maxPrice;
      } else if (plan.minPrice !== undefined && plan.minPrice !== null) {
        newPlanPrice = plan.minPrice;
      } else {
        newPlanPrice = 0; // Default to 0 if both are missing, or handle as an error
        console.warn(`Plan ${plan._id} has no minPrice or maxPrice. Defaulting planPrice to 0.`);
      }

      // Update the plan document
      plan.planPrice = newPlanPrice;
      plan.minPrice = undefined; // Remove the field
      plan.maxPrice = undefined; // Remove the field

      await plan.save();
      console.log(`Migrated plan ${plan._id}: planPrice set to ${newPlanPrice}.`);
    }

    console.log('Plan price migration completed successfully.');
  } catch (error) {
    console.error('Error during plan price migration:', error);
    process.exit(1);
  } finally {
    mongoose.disconnect();
    console.log('MongoDB disconnected.');
  }
};

migratePlanPrices();
