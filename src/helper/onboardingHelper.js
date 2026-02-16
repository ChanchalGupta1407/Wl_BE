const User = require('../models/user');

exports.checkAndMarkOnboardingComplete = async (entity) => {
  if (!entity || !entity.owner) return;

  const profileComplete = entity.name && entity.contact_no && entity.address;

  const hasTables = entity.tables?.length > 0;
  const hasAmenities = entity.amenities?.length > 0;
  const hasSpaceTypes = entity.spacetypes?.length > 0;

  const isFullyOnboarded = profileComplete && hasTables && hasAmenities && hasSpaceTypes;

  if (isFullyOnboarded) {
    await User.findByIdAndUpdate(entity.owner, {
      isNewUser: false,
      onboardingCompletedAt: new Date(),
    });
  }
};
