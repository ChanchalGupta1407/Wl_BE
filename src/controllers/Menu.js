const Menu = require('../models/Menu');
const { BUYING_CATEGORIES } = require('../models/Menu');
const Entity = require('../models/entity');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { BedrockRuntimeClient, InvokeModelCommand } = require('@aws-sdk/client-bedrock-runtime');

// ─── CREATE ───────────────────────────────────────────────────────────────────

exports.createMenuItem = asyncErrorHandler(async (req, res) => {
  const {
    name, description, price, category, buyingCategory,
    foodType, tags, preparationTime, servingSize,
    customizations, isRecommended, image, entityId, isAvailable, sortOrder,
  } = req.body;

  const entity = await Entity.findById(entityId);
  if (!entity) return error(res, 404, 'Entity not found.');

  const menuItem = new Menu({
    name, description, price, category,
    buyingCategory: buyingCategory || 'Other',
    foodType: foodType || 'veg',
    tags: tags || [],
    preparationTime: preparationTime || 15,
    servingSize,
    customizations: customizations || [],
    isRecommended: isRecommended || false,
    image, entity: entityId,
    isAvailable: isAvailable !== undefined ? isAvailable : true,
    sortOrder: sortOrder || 0,
  });

  await menuItem.save();
  success(res, 201, 'Menu item created successfully', { menuItem });
});

// ─── BULK CREATE ──────────────────────────────────────────────────────────────

exports.bulkCreateMenuItems = asyncErrorHandler(async (req, res) => {
  const { items, entityId } = req.body;

  if (!items || !Array.isArray(items) || items.length === 0) {
    return error(res, 400, 'Items array is required and must not be empty.');
  }

  const entity = await Entity.findById(entityId);
  if (!entity) return error(res, 404, 'Entity not found.');

  const menuItems = items.map((item) => ({
    name: item.name,
    description: item.description || '',
    price: item.price,
    category: item.category || 'Other',
    buyingCategory: item.buyingCategory || 'Other',
    foodType: item.foodType || 'veg',
    tags: item.tags || [],
    preparationTime: item.preparationTime || 15,
    servingSize: item.servingSize || '',
    image: item.image || '',
    entity: entityId,
    isAvailable: true,
  }));

  const created = await Menu.insertMany(menuItems, { ordered: false });
  success(res, 201, `${created.length} menu items created successfully`, { menuItems: created });
});

// ─── READ ─────────────────────────────────────────────────────────────────────

exports.getMenuItems = asyncErrorHandler(async (req, res) => {
  const { entityId, buyingCategory, foodType, search, page = 1, limit = 50 } = req.query;

  const query = {};
  if (entityId) query.entity = entityId;
  if (buyingCategory) query.buyingCategory = buyingCategory;
  if (foodType) query.foodType = foodType;
  if (search) {
    query.$or = [
      { name: { $regex: search, $options: 'i' } },
      { description: { $regex: search, $options: 'i' } },
      { tags: { $regex: search, $options: 'i' } },
    ];
  }

  const skip = (parseInt(page) - 1) * parseInt(limit);
  const [menuItems, total] = await Promise.all([
    Menu.find(query)
      .populate('entity', 'name')
      .sort({ sortOrder: 1, createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit)),
    Menu.countDocuments(query),
  ]);

  success(res, 200, 'Menu items fetched successfully', {
    menuItems,
    pagination: {
      total,
      page: parseInt(page),
      limit: parseInt(limit),
      totalPages: Math.ceil(total / parseInt(limit)),
    },
  });
});

exports.getMenuItemById = asyncErrorHandler(async (req, res) => {
  const menuItem = await Menu.findById(req.params.id).populate('entity', 'name');
  if (!menuItem) return error(res, 404, 'Menu item not found');
  success(res, 200, 'Menu item fetched successfully', { menuItem });
});

// Public endpoint — grouped by buyingCategory for customer browsing
exports.getMenuByEntity = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;
  const { foodType } = req.query;

  const query = { entity: entityId, isAvailable: true };
  if (foodType) query.foodType = foodType;

  const menuItems = await Menu.find(query)
    .select('-__v')
    .sort({ buyingCategory: 1, sortOrder: 1, name: 1 });

  // Group by buyingCategory
  const grouped = {};
  menuItems.forEach((item) => {
    const cat = item.buyingCategory || 'Other';
    if (!grouped[cat]) grouped[cat] = [];
    grouped[cat].push(item);
  });

  // Return as ordered array with category labels
  const categories = Object.keys(grouped).map((cat) => ({
    category: cat,
    items: grouped[cat],
  }));

  success(res, 200, 'Entity menu fetched successfully', { categories, total: menuItems.length });
});

// ─── UPDATE ───────────────────────────────────────────────────────────────────

exports.updateMenuItem = asyncErrorHandler(async (req, res) => {
  const {
    name, description, price, category, buyingCategory, foodType,
    tags, preparationTime, servingSize, customizations,
    isRecommended, image, isAvailable, sortOrder,
  } = req.body;

  const menuItem = await Menu.findByIdAndUpdate(
    req.params.id,
    {
      name, description, price, category, buyingCategory,
      foodType, tags, preparationTime, servingSize,
      customizations, isRecommended, image, isAvailable, sortOrder,
    },
    { new: true, runValidators: true },
  ).populate('entity', 'name');

  if (!menuItem) return error(res, 404, 'Menu item not found');
  success(res, 200, 'Menu item updated successfully', { menuItem });
});

exports.toggleAvailability = asyncErrorHandler(async (req, res) => {
  const menuItem = await Menu.findById(req.params.id);
  if (!menuItem) return error(res, 404, 'Menu item not found');

  menuItem.isAvailable = !menuItem.isAvailable;
  await menuItem.save();
  success(res, 200, `Menu item marked as ${menuItem.isAvailable ? 'available' : 'unavailable'}`, { menuItem });
});

// ─── DELETE ───────────────────────────────────────────────────────────────────

exports.deleteMenuItem = asyncErrorHandler(async (req, res) => {
  const menuItem = await Menu.findByIdAndDelete(req.params.id);
  if (!menuItem) return error(res, 404, 'Menu item not found');
  success(res, 200, 'Menu item deleted successfully');
});

// ─── MENU UPLOAD & AI EXTRACTION ──────────────────────────────────────────────

exports.uploadAndExtractMenu = asyncErrorHandler(async (req, res) => {
  if (!req.files || !req.files.menuFile) {
    return error(res, 400, 'Please upload a menu file (PDF or image).');
  }

  const file = req.files.menuFile;
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

  if (!allowedTypes.includes(file.mimetype)) {
    return error(res, 400, 'File must be a JPEG, PNG, WebP image or PDF.');
  }

  try {
    const client = new BedrockRuntimeClient({
      region: process.env.AWS_REGION,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      },
    });

    const base64 = file.data.toString('base64');
    const mimeType = file.mimetype;

    const prompt = `You are an expert menu parser. Analyze this menu document and extract all food/beverage items.

For each item, return a JSON array where each object has:
- "name": string (item name)
- "description": string (brief description if visible, else empty string)
- "price": number (price in INR, just the number)
- "category": string (e.g., "Starters", "Main Course", "Beverages", "Desserts")
- "foodType": one of "veg", "non-veg", "egg", "vegan" (determine from item name/description, default to "veg" if unclear)

Rules:
- Return ONLY the JSON array, no other text
- If price is not clearly visible, estimate 0
- Group similar items under logical categories
- If the image/document is not a menu, return an empty array []`;

    const content = [{ text: prompt }];

    // Add image or document based on type
    if (mimeType === 'application/pdf') {
      content.push({
        document: {
          format: 'pdf',
          name: 'menu',
          source: { bytes: base64 },
        },
      });
    } else {
      content.push({
        image: {
          format: mimeType.split('/')[1] === 'jpeg' ? 'jpeg' : mimeType.split('/')[1],
          source: { bytes: base64 },
        },
      });
    }

    const payload = {
      schemaVersion: 'messages-v1',
      messages: [{ role: 'user', content }],
      inferenceConfig: { maxTokens: 4096, temperature: 0.2 },
    };

    const command = new InvokeModelCommand({
      modelId: process.env.BEDROCK_MODEL_ID || 'anthropic.claude-3-sonnet-20240229-v1:0',
      body: JSON.stringify(payload),
      contentType: 'application/json',
      accept: 'application/json',
    });

    const response = await client.send(command);
    const raw = new TextDecoder().decode(response.body);
    const result = JSON.parse(raw);
    const modelOutput = result?.output?.message?.content?.[0]?.text || '[]';

    // Parse AI response, handling potential markdown code fences
    let extractedItems = [];
    try {
      const cleanOutput = modelOutput
        .replace(/```json\n?/g, '')
        .replace(/```\n?/g, '')
        .trim();
      extractedItems = JSON.parse(cleanOutput);
    } catch (parseErr) {
      console.error('Failed to parse AI menu extraction:', parseErr);
      return error(res, 422, 'Could not parse menu from the uploaded file. Please try a clearer image or add items manually.');
    }

    if (!Array.isArray(extractedItems)) {
      extractedItems = [];
    }

    success(res, 200, `Extracted ${extractedItems.length} items from menu`, {
      extractedItems,
    });
  } catch (err) {
    console.error('Bedrock menu extraction error:', err);
    return error(res, 500, 'Menu extraction failed. Please try again or add items manually.');
  }
});

// ─── UTILITIES ────────────────────────────────────────────────────────────────

exports.getBuyingCategories = asyncErrorHandler(async (req, res) => {
  success(res, 200, 'Buying categories fetched successfully', {
    categories: BUYING_CATEGORIES,
  });
});
