/**
 * Workspace browse categories — single source of truth.
 * Maps user-facing categories to entity.venueTier values.
 */
const WORKSPACE_CATEGORIES = [
  {
    id: 'vip',
    label: 'VIP',
    description: 'Exclusive premium workspaces with top-tier amenities.',
    venueTier: 'vip',
    sortOrder: 1,
  },
  {
    id: 'premium',
    label: 'Premium',
    description: 'Upscale workspaces for a elevated work experience.',
    venueTier: 'premium',
    sortOrder: 2,
  },
  {
    id: 'economical',
    label: 'Economical',
    description: 'Budget-friendly workspaces with great value.',
    venueTier: 'standard',
    sortOrder: 3,
  },
];

const CATEGORY_BY_ID = Object.fromEntries(WORKSPACE_CATEGORIES.map((c) => [c.id, c]));

const CATEGORY_BY_VENUE_TIER = Object.fromEntries(
  WORKSPACE_CATEGORIES.map((c) => [c.venueTier, c]),
);

const getPublicWorkspaceCategories = () =>
  [...WORKSPACE_CATEGORIES]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(({ id, label, description, venueTier, sortOrder }) => ({
      id,
      label,
      description,
      venueTier,
      sortOrder,
    }));

const getVenueTierForCategory = (categoryId) => {
  if (!categoryId) return null;
  return CATEGORY_BY_ID[String(categoryId).toLowerCase()]?.venueTier ?? null;
};

/** Mongo filter for entity list — treats missing venueTier as standard/economical. */
const buildVenueTierFilterForCategory = (categoryId) => {
  const tier = getVenueTierForCategory(categoryId);
  if (!tier) return null;

  if (tier === 'standard') {
    return {
      $or: [{ venueTier: 'standard' }, { venueTier: { $exists: false } }, { venueTier: null }],
    };
  }

  return { venueTier: tier };
};

const getCategoryForVenueTier = (venueTier) => {
  const normalized = venueTier || 'standard';
  return CATEGORY_BY_VENUE_TIER[normalized] ?? CATEGORY_BY_VENUE_TIER.standard;
};

const isValidWorkspaceCategory = (categoryId) =>
  Boolean(categoryId && CATEGORY_BY_ID[String(categoryId).toLowerCase()]);

module.exports = {
  WORKSPACE_CATEGORIES,
  getPublicWorkspaceCategories,
  getVenueTierForCategory,
  buildVenueTierFilterForCategory,
  getCategoryForVenueTier,
  isValidWorkspaceCategory,
};
