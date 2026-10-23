const buildEventCityFilter = async (city) => {
  const trimmed = String(city || '').trim();
  if (!trimmed || trimmed.toLowerCase() === 'all') return null;

  const cityRegex = new RegExp(`^${escapeRegex(trimmed)}$`, 'i');
  const orClause = [{ 'location.city': cityRegex }];

  const addressIds = await Address.find({ city: cityRegex }).distinct('_id');
  if (addressIds.length > 0) {
    const venueIds = await Entity.find({
      address: { $in: addressIds },
      isDeleted: { $ne: true },
    }).distinct('_id');
    if (venueIds.length > 0) {
      orClause.push({ venueId: { $in: venueIds } });
    }
  }

  return { $or: orClause };
};
