const Menu = require("../models/Menu");
const Entity = require("../models/entity"); // Assuming an Entity model exists
const asyncErrorHandler = require("../utils/asyncErrorHandler");
const { success, error } = require("../utils/responseHandler");
const {
  validateRequiredFields,
  isValidObjectId,
} = require("../utils/validationHelpers");

/**
 * @description Creates a new menu item for a specific entity (restaurant).
 * @route POST /api/menuitems
 * @param {object} req - The request object containing menu item details (name, description, price, category, image, entityId, isAvailable).
 * @param {object} res - The response object.
 */
exports.createMenuItem = asyncErrorHandler(async (req, res) => {
  const { name, description, price, category, image, entityId, isAvailable } =
    req.body;

  const validationError = validateRequiredFields(req.body, [
    "name",
    "price",
    "category",
    "entityId",
  ]);
  if (validationError) {
    return error(res, 400, validationError);
  }

  if (!isValidObjectId(entityId)) {
    return error(res, 400, "Invalid Entity ID.");
  }

  // Check if entity exists
  const entity = await Entity.findById(entityId);
  if (!entity) {
    return error(res, 404, "Entity not found.");
  }

  const menuItem = new Menu({
    name,
    description,
    price,
    category,
    image,
    entity: entityId,
    isAvailable,
  });

  await menuItem.save();
  success(res, 201, "Menu item created successfully", { menuItem });
});

/**
 * @description Retrieves all menu items, with an option to filter by entity ID.
 * @route GET /api/menuitems
 * @param {object} req - The request object, optionally containing an 'entityId' query parameter.
 * @param {object} res - The response object.
 */
exports.getMenuItems = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.query;
  let query = {};
  if (entityId) {
    if (!isValidObjectId(entityId)) {
      return error(res, 400, "Invalid Entity ID.");
    }
    query.entity = entityId;
  }
  const menuItems = await Menu.find(query).populate("entity", "name");
  success(res, 200, "Menu items fetched successfully", { menuItems });
});

/**
 * @description Retrieves a single menu item by its unique ID.
 * @route GET /api/menuitems/:id
 * @param {object} req - The request object containing the ID of the menu item.
 * @param {object} res - The response object.
 */
exports.getMenuItemById = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return error(res, 400, "Invalid Menu Item ID.");
  }

  const menuItem = await Menu.findById(id).populate("entity", "name");
  if (!menuItem) {
    return error(res, 404, "Menu item not found");
  }
  success(res, 200, "Menu item fetched successfully", { menuItem });
});

/**
 * @description Updates an existing menu item identified by its ID.
 * @route PUT /api/menuitems/:id
 * @param {object} req - The request object containing the ID and updated menu item details.
 * @param {object} res - The response object.
 */
exports.updateMenuItem = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const { name, description, price, category, image, isAvailable } = req.body;

  if (!isValidObjectId(id)) {
    return error(res, 400, "Invalid Menu Item ID.");
  }

  const menuItem = await Menu.findByIdAndUpdate(
    id,
    { name, description, price, category, image, isAvailable },
    { new: true, runValidators: true },
  ).populate("entity", "name");

  if (!menuItem) {
    return error(res, 404, "Menu item not found");
  }
  success(res, 200, "Menu item updated successfully", { menuItem });
});

/**
 * @description Deletes a menu item identified by its ID.
 * @route DELETE /api/menuitems/:id
 * @param {object} req - The request object containing the ID of the menu item to delete.
 * @param {object} res - The response object.
 */
exports.deleteMenuItem = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return error(res, 400, "Invalid Menu Item ID.");
  }

  const menuItem = await Menu.findByIdAndDelete(id);
  if (!menuItem) {
    return error(res, 404, "Menu item not found");
  }
  success(res, 200, "Menu item deleted successfully");
});
