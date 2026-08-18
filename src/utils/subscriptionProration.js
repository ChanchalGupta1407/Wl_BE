/**
 * Proration when switching plans mid-cycle.
 * Credit from the current plan applies only on UPGRADES (higher tier or higher price).
 * Downgrades (e.g. VIP → Premium/Economical) are charged at the full new plan price.
 */

const isPlanUpgrade = (oldPlan, newPlan) => {
  if (!oldPlan || !newPlan) return false;

  const oldPrice = Number(oldPlan.planPrice) || 0;
  const newPrice = Number(newPlan.planPrice) || 0;

  if (newPrice < oldPrice) return false;

  const oldTier = Number(oldPlan.tier) || 1;
  const newTier = Number(newPlan.tier) || 1;

  if (newTier !== oldTier) return newTier > oldTier;

  return newPrice > oldPrice;
};

const calculateSubscriptionProration = ({
  oldPlan,
  newPlan,
}) => {
  const newPlanPrice = Number(newPlan?.planPrice) || 0;
  
  // The user explicitly requested NO PRORATION for any plan switch.
  // "dont make it less for any plan"
  // Therefore, the effective price is always the full new plan price,
  // and no prorated credit is ever applied.
  return { 
    proratedCredit: 0, 
    remainingDays: 0, 
    totalDays: 0, 
    effectivePrice: newPlanPrice, 
    isUpgrade: isPlanUpgrade(oldPlan, newPlan) 
  };
};

module.exports = { isPlanUpgrade, calculateSubscriptionProration };
