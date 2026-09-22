const Menu = require('../models/Menu');
const { BUYING_CATEGORIES } = require('../models/Menu');
const Entity = require('../models/entity');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const FoodOrder = require('../models/FoodOrder');
const subscriptionService = require('../services/subscriptionService');
const { hasPlanCapability } = require('../services/planRulesService');
const mongoose = require('mongoose');
const {
  BedrockRuntimeClient,
  ConverseCommand,
  InvokeModelCommand,
} = require('@aws-sdk/client-bedrock-runtime');
const { optimizeMenuPdf } = require('../utils/pdfFilter');

// ─── CREATE ───────────────────────────────────────────────────────────────────

exports.createMenuItem = asyncErrorHandler(async (req, res) => {
  const {
    name,
    description,
    price,
    category,
    buyingCategory,
    foodType,
    tags,
    preparationTime,
    servingSize,
    customizations,
    isRecommended,
    image,
    entityId,
    isAvailable,
    sortOrder,
  } = req.body;

  const finalEntityId = (req.user && ['entity', 'entity_manager'].includes(req.user.role)) ? req.user.entity_id : entityId;

  const entity = await Entity.findById(finalEntityId);
  if (!entity) return error(res, 404, 'Entity not found.');

  const menuItem = new Menu({
    name,
    description,
    price,
    category,
    buyingCategory: buyingCategory || 'Other',
    foodType: foodType || 'veg',
    tags: tags || [],
    preparationTime: preparationTime || 15,
    servingSize,
    customizations: customizations || [],
    isRecommended: isRecommended || false,
    image,
    entity: finalEntityId,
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

  const finalEntityId = (req.user && ['entity', 'entity_manager'].includes(req.user.role)) ? req.user.entity_id : entityId;

  const entity = await Entity.findById(finalEntityId);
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
    entity: finalEntityId,
    isAvailable: true,
  }));

  const created = await Menu.insertMany(menuItems, { ordered: false });
  success(res, 201, `${created.length} menu items created successfully`, { menuItems: created });
});

// ─── READ ─────────────────────────────────────────────────────────────────────

exports.getMenuItems = asyncErrorHandler(async (req, res) => {
  const { entityId, buyingCategory, foodType, search, page = 1, limit = 50 } = req.query;

  const query = {};
  
  if (req.user && ['entity', 'entity_manager'].includes(req.user.role)) {
    query.entity = req.user.entity_id;
  } else if (entityId) {
    query.entity = entityId;
  }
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
  
  if (req.user && ['entity', 'entity_manager'].includes(req.user.role) && menuItem.entity._id.toString() !== req.user.entity_id.toString()) {
    return error(res, 403, 'Unauthorized to access this menu item');
  }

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

  // Get current time in HH:MM format (IST)
  const now = new Date();
  const istOffset = 5.5 * 60 * 60 * 1000;
  const istTime = new Date(now.getTime() + istOffset);
  const currentHHMM = `${String(istTime.getUTCHours()).padStart(2, '0')}:${String(istTime.getUTCMinutes()).padStart(2, '0')}`;

  // Filter based on scheduling
  const filteredItems = menuItems.filter((item) => {
    if (item.availableFromTime && item.availableToTime) {
      if (item.availableFromTime <= item.availableToTime) {
        return currentHHMM >= item.availableFromTime && currentHHMM <= item.availableToTime;
      } else {
        // Overnight availability (e.g. 22:00 to 04:00)
        return currentHHMM >= item.availableFromTime || currentHHMM <= item.availableToTime;
      }
    }
    return true;
  });

  // Group by buyingCategory or category
  const grouped = {};
  filteredItems.forEach((item) => {
    const cat =
      item.buyingCategory && item.buyingCategory !== 'Other'
        ? item.buyingCategory
        : item.category || 'Other';
    if (!grouped[cat]) grouped[cat] = [];
    grouped[cat].push(item);
  });

  // Return as ordered array with category labels
  const categories = Object.keys(grouped).map((cat) => ({
    category: cat,
    items: grouped[cat],
  }));

  // VIP Personalized Recommendations
  if (req.user && req.user.role === 'professional' && req.user.user_id) {
    try {
      const activeSub = await subscriptionService.getActiveSubscription(req.user.user_id, 'User');
      if (activeSub && hasPlanCapability(activeSub.plan, 'personalizedMenuRecommendations')) {
        
        // 1. Get user's top ordered items
        const userOrders = await FoodOrder.aggregate([
          { $match: { customer: new mongoose.Types.ObjectId(req.user.user_id), entity: new mongoose.Types.ObjectId(entityId) } },
          { $unwind: "$items" },
          { $group: { _id: "$items.menuItem", count: { $sum: "$items.quantity" } } },
          { $sort: { count: -1 } },
          { $limit: 3 }
        ]);
        const userFavoriteIds = userOrders.map(o => o._id.toString());

        // 2. Get entity's popular items
        const popularOrders = await FoodOrder.aggregate([
          { $match: { entity: new mongoose.Types.ObjectId(entityId) } },
          { $unwind: "$items" },
          { $group: { _id: "$items.menuItem", count: { $sum: "$items.quantity" } } },
          { $sort: { count: -1 } },
          { $limit: 3 }
        ]);
        const popularIds = popularOrders.map(o => o._id.toString());

        // 3. Recommended items flag
        const recommendedItems = filteredItems.filter(item => item.isRecommended);

        // Combine and deduplicate
        const recommendationMap = new Map();
        
        // Add user favorites first
        filteredItems.forEach(item => {
          if (userFavoriteIds.includes(item._id.toString()) && !recommendationMap.has(item._id.toString())) {
            recommendationMap.set(item._id.toString(), item);
          }
        });

        // Add popular items
        filteredItems.forEach(item => {
          if (popularIds.includes(item._id.toString()) && !recommendationMap.has(item._id.toString())) {
            recommendationMap.set(item._id.toString(), item);
          }
        });

        // Add manually recommended
        recommendedItems.forEach(item => {
          if (!recommendationMap.has(item._id.toString())) {
            recommendationMap.set(item._id.toString(), item);
          }
        });

        const finalRecommendations = Array.from(recommendationMap.values()).slice(0, 8);

        if (finalRecommendations.length > 0) {
          categories.unshift({
            category: 'Recommended for You',
            items: finalRecommendations
          });
        }
      }
    } catch (err) {
      console.error('Error generating VIP menu recommendations:', err);
    }
  }

  success(res, 200, 'Entity menu fetched successfully', {
    categories,
    total: filteredItems.length,
    kitchenStatus:
      (await Entity.findById(entityId).select('kitchenStatus'))?.kitchenStatus || 'normal',
  });
});

// ─── UPDATE ───────────────────────────────────────────────────────────────────

exports.updateMenuItem = asyncErrorHandler(async (req, res) => {
  const {
    name,
    description,
    price,
    category,
    buyingCategory,
    foodType,
    tags,
    preparationTime,
    servingSize,
    customizations,
    isRecommended,
    image,
    isAvailable,
    sortOrder,
  } = req.body;

  const filter = { _id: req.params.id };
  if (req.user && ['entity', 'entity_manager'].includes(req.user.role)) {
    filter.entity = req.user.entity_id;
  }

  const menuItem = await Menu.findOneAndUpdate(
    filter,
    {
      name,
      description,
      price,
      category,
      buyingCategory,
      foodType,
      tags,
      preparationTime,
      servingSize,
      customizations,
      isRecommended,
      image,
      isAvailable,
      sortOrder,
    },
    { new: true, runValidators: true },
  ).populate('entity', 'name');

  if (!menuItem) return error(res, 404, 'Menu item not found or unauthorized');
  success(res, 200, 'Menu item updated successfully', { menuItem });
});

exports.toggleAvailability = asyncErrorHandler(async (req, res) => {
  const filter = { _id: req.params.id };
  if (req.user && ['entity', 'entity_manager'].includes(req.user.role)) {
    filter.entity = req.user.entity_id;
  }

  const menuItem = await Menu.findOne(filter);
  if (!menuItem) return error(res, 404, 'Menu item not found or unauthorized');

  menuItem.isAvailable = !menuItem.isAvailable;
  await menuItem.save();
  success(res, 200, `Menu item marked as ${menuItem.isAvailable ? 'available' : 'unavailable'}`, {
    menuItem,
  });
});

// ─── DELETE ───────────────────────────────────────────────────────────────────

exports.deleteMenuItem = asyncErrorHandler(async (req, res) => {
  const filter = { _id: req.params.id };
  if (req.user && ['entity', 'entity_manager'].includes(req.user.role)) {
    filter.entity = req.user.entity_id;
  }

  const menuItem = await Menu.findOneAndDelete(filter);
  if (!menuItem) return error(res, 404, 'Menu item not found or unauthorized');
  success(res, 200, 'Menu item deleted successfully');
});

exports.bulkDeleteMenuItems = asyncErrorHandler(async (req, res) => {
  const { itemIds } = req.body;

  if (!itemIds || !Array.isArray(itemIds) || itemIds.length === 0) {
    return error(res, 400, 'itemIds array is required.');
  }

  const filter = { _id: { $in: itemIds } };
  if (req.user && ['entity', 'entity_manager'].includes(req.user.role)) {
    filter.entity = req.user.entity_id;
  }

  const result = await Menu.deleteMany(filter);
  
  if (result.deletedCount === 0) {
    return error(res, 404, 'No menu items found or unauthorized to delete.');
  }

  success(res, 200, `${result.deletedCount} menu items deleted successfully`, {
    deletedCount: result.deletedCount
  });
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

    const mimeType = file.mimetype;
    let fileData = file.data;

    // Filter PDF to remove blank/cover pages
    if (mimeType === 'application/pdf') {
      try {
        fileData = await optimizeMenuPdf(fileData);
      } catch (pdfErr) {
        if (pdfErr.message === 'INVALID_PDF_STRUCTURE') {
          return error(res, 400, 'The uploaded PDF file is invalid or corrupted. Please ensure it is a valid PDF document or upload an image instead.');
        }
        throw pdfErr; // let the outer block catch anything else
      }
    }

    // File size limits - AWS Bedrock strictly rejects payloads above exactly 4.5 MB (4,500,000 bytes).
    const MAX_FILE_SIZE = 4500000;
    const isPdf = file.mimetype === 'application/pdf';
    const fileTypeLabel = isPdf ? 'PDF' : 'image';

    if (fileData.length > MAX_FILE_SIZE) {
      return error(
        res,
        400,
        `The uploaded file is too large (${(fileData.length / 1000 / 1000).toFixed(2)} MB). Please upload a ${fileTypeLabel} strictly smaller than 4.5 MB. Tip: Try compressing your ${fileTypeLabel} before uploading.`
      );
    }

const prompt = `Extract all food/beverage items from this menu into a JSON array of objects. To save space, ONLY output the minimum required keys:
[{"name":"str","price":num,"category":"str"}]

Rules:
1. ONLY output the JSON array, no other text.
2. Group similar items under logical categories.
3. OMIT descriptions, iconName, foodType, and customizations entirely from the JSON objects. Keep the JSON as tiny as possible. This is CRITICAL.
4. Return [] if image is not a menu.
5. EXHAUSTIVE EXTRACTION (CRITICAL): You MUST extract EVERY SINGLE item present on the menu. Menus can have 150-200+ items. You must NOT skip, summarize, or omit any items under any circumstances. Take your time and be absolutely exhaustive.`;

    const content = [{ text: prompt }];

    // Add image or document based on type
    if (mimeType === 'application/pdf') {
      content.push({
        document: {
          format: 'pdf',
          name: 'menu',
          source: { bytes: fileData }, // ConverseCommand accepts Uint8Array directly
        },
      });
    } else {
      content.push({
        image: {
          format: mimeType.split('/')[1] === 'jpeg' ? 'jpeg' : mimeType.split('/')[1],
          source: { bytes: fileData }, // ConverseCommand accepts Uint8Array directly
        },
      });
    }

    const command = new ConverseCommand({
      modelId: process.env.BEDROCK_VISION_MODEL_ID || 'anthropic.claude-3-5-sonnet-20240620-v1:0',
      messages: [{ role: 'user', content }],
      inferenceConfig: { maxTokens: 8192, temperature: 0.2 },
    });

    const response = await client.send(command);
    const modelOutput = response?.output?.message?.content?.[0]?.text || '[]';

    // Parse AI response, handling potential markdown code fences
    let extractedItems = [];
    try {
      let cleanOutput = modelOutput
        .replace(/```json\n?/g, '')
        .replace(/```\n?/g, '')
        .trim();
        
      const match = cleanOutput.match(/\[[\s\S]*\]/);
      if (match) {
        cleanOutput = match[0];
      }

      extractedItems = JSON.parse(cleanOutput);
    } catch (parseErr) {
      console.error('Failed to parse AI menu extraction:', parseErr);
      return error(
        res,
        422,
        'Could not parse menu from the uploaded file. Please try a clearer image or add items manually.',
      );
    }

    if (!Array.isArray(extractedItems)) {
      extractedItems = [];
    }

    // Sanitize and format extracted items
    const sanitizedItems = extractedItems.map((item) => {
      const icon = item.iconName || 'shallow-pan-of-food';
      const cleanIcon = icon.toLowerCase().replace(/_/g, '-').replace(/\s+/g, '-');
      const imageUrl = `https://api.iconify.design/noto:${cleanIcon}.svg`;

      const sanitized = {
        name: item.name || 'Unnamed Item',
        description: item.description || '',
        price: Number(item.price) || 0,
        category: item.category || 'General',
        foodType: ['veg', 'non-veg', 'egg', 'vegan'].includes(item.foodType)
          ? item.foodType
          : 'veg',
        image: imageUrl,
        customizations: Array.isArray(item.customizations)
          ? item.customizations.map((cust) => ({
              name: cust.name || 'Customization',
              isRequired: Boolean(cust.isRequired),
              minSelections: Number(cust.minSelections) || 0,
              maxSelections: Number(cust.maxSelections) || 1,
              options: Array.isArray(cust.options)
                ? cust.options.map((opt) => ({
                    label: opt.label || 'Option',
                    extraPrice: Number(opt.extraPrice) || 0,
                  }))
                : [],
            }))
          : [],
      };
      return sanitized;
    });

    success(res, 200, `Extracted ${sanitizedItems.length} items from menu`, {
      extractedItems: sanitizedItems,
    });
  } catch (err) {
    console.error('Bedrock menu extraction error:', err);
    return error(res, 500, 'Menu extraction failed. Please try again or add items manually.');
  }
});

// ─── AI GENERATION ENDPOINTS ──────────────────────────────────────────────────

exports.generateItemDescription = asyncErrorHandler(async (req, res) => {
  const { name, category, foodType, tags } = req.body;

  if (!name) {
    return error(res, 400, 'Item name is required for generation.');
  }

  const prompt = `You are a creative, modern culinary copywriter writing a menu description for a restaurant. 

Task: Write a 2-sentence description for the following dish.
Dish Name: ${name}
Category: ${category || 'Unknown'}
Dietary Type: ${foodType || 'Unknown'}
Tags: ${(tags || []).join(', ')}

CRITICAL RULES:
1. DO NOT start the description with the word "Indulge", "Treat yourself", "Experience", or "Savor".
2. DO NOT use generic filler phrases. Every description must be completely unique.
3. Keep it punchy, modern, and appetizing. Focus on the flavor profile, texture, or the experience of eating it.
4. Do not include the name of the dish itself in the description. Just the descriptive copy.`;

  try {
    const client = new BedrockRuntimeClient({
      region: process.env.AWS_REGION,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      },
    });

    const command = new ConverseCommand({
      modelId: process.env.BEDROCK_VISION_MODEL_ID || 'anthropic.claude-3-sonnet-20240229-v1:0',
      messages: [{ role: 'user', content: [{ text: prompt }] }],
      inferenceConfig: { maxTokens: 200, temperature: 0.7 },
    });

    const response = await client.send(command);

    // Safety check as Nova may return slightly different content structure compared to Claude
    let description = '';
    if (response?.output?.message?.content?.[0]?.text) {
      description = response.output.message.content[0].text.trim();
    } else if (response?.output?.content?.[0]?.text) {
      description = response.output.content[0].text.trim();
    }

    success(res, 200, 'Description generated successfully', { description });
  } catch (err) {
    console.error('Bedrock description generation error:', err);
    return error(res, 500, 'Description generation failed.');
  }
});

exports.generateItemImage = asyncErrorHandler(async (req, res) => {
  const { name, category, foodType, description } = req.body;

  if (!name) {
    return error(res, 400, 'Item name is required for generation.');
  }

  const prompt = `A professional food photography shot of ${name}. ${description || ''} It is a ${foodType || ''} dish, typically found in ${category || 'restaurant'} category. High resolution, mouth-watering, perfectly lit, set on a premium restaurant table background, soft bokeh, natural lighting, appetizing styling, 4k.`;

  try {
    const client = new BedrockRuntimeClient({
      region: process.env.AWS_REGION,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      },
    });

    const payload = {
      taskType: 'TEXT_IMAGE',
      textToImageParams: {
        text: prompt,
      },
      imageGenerationConfig: {
        numberOfImages: 1,
        height: 1024,
        width: 1024,
        cfgScale: 8.0,
      },
    };

    // Note: Nova Canvas is currently generally available in us-east-1, us-west-2, etc.
    // If the client's AWS_REGION is ap-south-1 (Mumbai), Nova Canvas may not be supported yet.
    // Using Amazon Titan Image Generator G1 V2 as a safer region-agnostic fallback for now,
    // since V1 is EOL and Nova Canvas might not be in ap-south-1.
    const command = new InvokeModelCommand({
      modelId: 'amazon.titan-image-generator-v2:0',
      body: JSON.stringify(payload),
      contentType: 'application/json',
      accept: 'application/json',
    });

    const response = await client.send(command);
    const responseBody = JSON.parse(new TextDecoder().decode(response.body));

    // Both Titan V2 and Nova Canvas return images in base64 format under the "images" array
    const base64Image = responseBody.images?.[0] || responseBody.imagesBase64?.[0];

    if (!base64Image) {
      throw new Error('No image returned from Bedrock');
    }

    success(res, 200, 'Image generated successfully', {
      imageBase64: `data:image/png;base64,${base64Image}`,
    });
  } catch (err) {
    console.error('Bedrock image generation error:', err);
    return error(res, 500, 'Image generation failed.');
  }
});

// ─── AI CATEGORIZATION (Admin) ────────────────────────────────────────────────

/**
 * POST /menuitems/ai-categorize
 * Uses Bedrock to suggest buyingCategory for menu items.
 * Body: { itemIds: string[] } — items to categorize
 */
exports.aiCategorizeItems = asyncErrorHandler(async (req, res) => {
  const { itemIds } = req.body;

  if (!itemIds || !Array.isArray(itemIds) || itemIds.length === 0) {
    return error(res, 400, 'itemIds array is required.');
  }

  const filter = { _id: { $in: itemIds.slice(0, 50) } };
  if (req.user && ['entity', 'entity_manager'].includes(req.user.role)) {
    filter.entity = req.user.entity_id;
  }

  // Cap at 50 items per request to avoid huge prompts
  const items = await Menu.find(filter)
    .select('name description category foodType buyingCategory')
    .lean();

  if (items.length === 0) {
    return error(res, 404, 'No menu items found for the given IDs.');
  }

  const buyingCatList = BUYING_CATEGORIES.join(', ');
  const itemsList = items
    .map(
      (item, i) =>
        `${i + 1}. "${item.name}" (category: ${item.category || 'N/A'}, foodType: ${item.foodType || 'N/A'}, description: ${item.description || 'N/A'})`,
    )
    .join('\n');

  const prompt = `You are a food menu categorization expert for WorkLeisure, a coworking-cafe platform.

WorkLeisure has these fixed buying categories:
${buyingCatList}

Here are the category descriptions:
- "Complementary Meals": Light snacks and small bites included with workspace bookings
- "Workleisure Combo Meals": Value combo meals designed for working professionals
- "Breakfast Meals": Morning breakfast items (eggs, toast, cereal, pancakes, etc.)
- "Gym Freaks Meals": High protein, healthy fitness-focused meals
- "Foody Meals": Regular lunch/dinner main course dishes
- "Healthy Meals": Low calorie, nutritious, diet-friendly meals
- "Fresh Meals": Fresh salads, smoothies, fresh juice items
- "Jain Meals": Jain food (no onion, garlic, root vegetables)
- "Chai Sutta": Tea, coffee and light snacks like biscuits, cookies
- "Beer with Chakna": Alcoholic beverages and bar snacks
- "Friends Drinks": Non-alcoholic beverages, mocktails, shakes, soft drinks
- "Party Drinks": Party-size beverages, cocktails, pitchers
- "Other": Items that don't clearly fit elsewhere

Categorize each item below into the MOST appropriate buying category:
${itemsList}

Return a JSON array with objects: {"id": "<item_id>", "suggestedCategory": "<buying_category>"}
Return ONLY the JSON array, no other text.`;

  try {
    const client = new BedrockRuntimeClient({
      region: process.env.AWS_REGION,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      },
    });

    const command = new ConverseCommand({
      modelId: process.env.BEDROCK_VISION_MODEL_ID || 'anthropic.claude-3-sonnet-20240229-v1:0',
      messages: [{ role: 'user', content: [{ text: prompt }] }],
      inferenceConfig: { maxTokens: 2048, temperature: 0.2 },
    });

    const response = await client.send(command);
    const modelOutput = response?.output?.message?.content?.[0]?.text || '[]';

    let suggestions = [];
    try {
      let cleanOutput = modelOutput
        .replace(/```json\n?/g, '')
        .replace(/```\n?/g, '')
        .trim();

      const match = cleanOutput.match(/\[[\s\S]*\]/);
      if (match) {
        cleanOutput = match[0];
      }

      suggestions = JSON.parse(cleanOutput);
    } catch (parseErr) {
      console.error('Failed to parse AI categorization:', parseErr);
      return error(res, 422, 'Could not parse AI categorization response.');
    }

    // Map item IDs properly (AI returns index-based, we need actual _ids)
    const result = items.map((item, i) => ({
      _id: item._id,
      name: item.name,
      currentCategory: item.buyingCategory,
      suggestedCategory: suggestions[i]?.suggestedCategory || 'Other',
    }));

    success(res, 200, `AI categorization suggestions for ${result.length} items`, {
      suggestions: result,
    });
  } catch (err) {
    console.error('Bedrock categorization error:', err);
    return error(res, 500, 'AI categorization failed. Please try again.');
  }
});

/**
 * PUT /menuitems/bulk-update-category
 * Bulk updates buyingCategory for multiple items.
 * Body: { updates: [{ _id: string, buyingCategory: string }] }
 */
exports.bulkUpdateCategory = asyncErrorHandler(async (req, res) => {
  const { updates } = req.body;

  if (!updates || !Array.isArray(updates) || updates.length === 0) {
    return error(res, 400, 'Updates array is required.');
  }

  const bulkOps = updates
    .filter((u) => u._id && BUYING_CATEGORIES.includes(u.buyingCategory))
    .map((u) => {
      const filter = { _id: u._id };
      if (req.user && ['entity', 'entity_manager'].includes(req.user.role)) {
        filter.entity = req.user.entity_id;
      }
      return {
        updateOne: {
          filter,
          update: { $set: { buyingCategory: u.buyingCategory } },
        },
      };
    });

  if (bulkOps.length === 0) {
    return error(
      res,
      400,
      'No valid updates provided. Ensure all buyingCategory values are valid.',
    );
  }

  const result = await Menu.bulkWrite(bulkOps);
  success(res, 200, `${result.modifiedCount} items updated successfully`, {
    modifiedCount: result.modifiedCount,
  });
});

// ─── DUPLICATE CHECKING ───────────────────────────────────────────────────────

/**
 * POST /menuitems/check-duplicates
 * Checks extracted items against existing menu items for the same entity.
 * Body: { items: [{name, price, ...}], entityId: string }
 * Returns: { newItems: [...], duplicates: [{extracted, existing}], similar: [{extracted, existing}] }
 */
exports.checkDuplicates = asyncErrorHandler(async (req, res) => {
  const { items, entityId } = req.body;

  if (!items || !Array.isArray(items) || items.length === 0) {
    return error(res, 400, 'Items array is required.');
  }
  if (!entityId) {
    return error(res, 400, 'entityId is required.');
  }

  const finalEntityId = (req.user && ['entity', 'entity_manager'].includes(req.user.role)) ? req.user.entity_id : entityId;

  // Get all existing items for this entity
  const existingItems = await Menu.find({ entity: finalEntityId })
    .select('name price category foodType buyingCategory description')
    .lean();

  // Build a map of lowercase names for fast lookup
  const existingNameMap = {};
  existingItems.forEach((item) => {
    const key = item.name.toLowerCase().trim();
    if (!existingNameMap[key]) existingNameMap[key] = [];
    existingNameMap[key].push(item);
  });

  const newItems = [];
  const duplicates = [];
  const similar = [];

  items.forEach((extracted, idx) => {
    const extractedName = (extracted.name || '').toLowerCase().trim();

    // Check for exact match (case-insensitive)
    if (existingNameMap[extractedName]) {
      duplicates.push({
        extractedIndex: idx,
        extracted,
        existing: existingNameMap[extractedName][0],
      });
      return;
    }

    // Check for similar names (simple substring / token matching)
    let bestMatch = null;
    let bestScore = 0;

    existingItems.forEach((existing) => {
      const existingName = existing.name.toLowerCase().trim();
      const score = calculateSimilarity(extractedName, existingName);
      if (score > bestScore && score >= 0.6) {
        bestScore = score;
        bestMatch = existing;
      }
    });

    if (bestMatch) {
      similar.push({
        extractedIndex: idx,
        extracted,
        existing: bestMatch,
        similarity: Math.round(bestScore * 100),
      });
    } else {
      newItems.push({ ...extracted, extractedIndex: idx });
    }
  });

  success(res, 200, 'Duplicate check completed', {
    newItems,
    duplicates,
    similar,
    summary: {
      total: items.length,
      new: newItems.length,
      duplicates: duplicates.length,
      similar: similar.length,
    },
  });
});

/**
 * Simple similarity score between two strings using token overlap (Jaccard-like).
 */
function calculateSimilarity(a, b) {
  if (!a || !b) return 0;

  const tokensA = new Set(a.split(/\s+/).filter(Boolean));
  const tokensB = new Set(b.split(/\s+/).filter(Boolean));

  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  tokensA.forEach((t) => {
    if (tokensB.has(t)) intersection++;
  });

  const union = new Set([...tokensA, ...tokensB]).size;
  return intersection / union;
}

// ─── UTILITIES ────────────────────────────────────────────────────────────────

exports.getBuyingCategories = asyncErrorHandler(async (req, res) => {
  success(res, 200, 'Buying categories fetched successfully', {
    categories: BUYING_CATEGORIES,
  });
});
