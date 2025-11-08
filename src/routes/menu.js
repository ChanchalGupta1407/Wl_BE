const express = require('express');
const router = express.Router();
const { validateEntityId, validateObjectId } = require('../middlewares/validators');
const { validateRequiredFields } = require('../utils/validationHelpers');
const {
  createMenuItem,
  getMenuItems,
  getMenuItemById,
  updateMenuItem,
  deleteMenuItem
} = require('../controllers/Menu');

// Reusable validators
const validateMenuItemId = validateEntityId('id', 'Menu');

// Create a new menu item
/**
 * @swagger
 * tags:
 *   name: Menu
 *   description: API for managing menu items for entities
 */

/**
 * @swagger
 * /menuitems:
 *   post:
 *     summary: Create a new menu item
 *     tags: [Menu]
 *     description: Creates a new menu item for a specific entity.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *               - price
 *               - category
 *               - entityId
 *             properties:
 *               name: { type: string, example: "Pasta Carbonara" }
 *               description: { type: string, example: "Creamy pasta with bacon and egg yolk." }
 *               price: { type: number, format: float, example: 18.50 }
 *               category: { type: string, enum: [Appetizer, Main Course, Dessert, Drink, Other], example: "Main Course" }
 *               image: { type: string, example: "https://example.com/carbonara.jpg" }
 *               entityId: { type: string, description: "ID of the entity this menu item belongs to.", example: "60d0fe4f5311236168a109c0" }
 *               isAvailable: { type: boolean, example: true }
 *     responses:
 *       201:
 *         description: Menu item created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/MenuItem'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   name: "Pasta Carbonara"
 *                   description: "Creamy pasta with bacon and egg yolk."
 *                   price: 18.50
 *                   category: "Main Course"
 *                   image: "https://example.com/carbonara.jpg"
 *                   entityId: "60d0fe4f5311236168a109c1"
 *                   isAvailable: true
 *                   createdAt: "2025-11-01T10:00:00.000Z"
 *                   updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Invalid input or missing required fields.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               MissingFields:
 *                 value:
 *                   success: false
 *                   message: "Missing required fields: name, price, category, entityId"
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Invalid price for menu item
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Unauthorized:
 *                 value:
 *                   success: false
 *                   message: Unauthorized - No token provided or token is invalid
 *       403:
 *         description: Forbidden
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - You do not have permission to create menu items for this entity
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InternalServerError:
 *                 value:
 *                   success: false
 *                   message: Internal server error
 *     x-code-samples:
 *       - lang: "JavaScript"
 *         source: |
 *           fetch('/api/menuitems', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               name: "Pasta Carbonara",
 *               price: 18.50,
 *               category: "Main Course",
 *               entityId: "60d0fe4f5311236168a109c1"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X POST "http://localhost:3000/api/menuitems" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"name": "Pasta Carbonara", "price": 18.50, "category": "Main Course", "entityId": "60d0fe4f5311236168a109c1"}'
 *   get:
 *     summary: Get all menu items
 *     tags: [Menu]
 *     description: Retrieves a list of all menu items, optionally filtered by entityId.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: entityId
 *         schema:
 *           type: string
 *         description: Optional. ID of the entity to filter menu items by.
 *     responses:
 *       200:
 *         description: A list of menu items.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/MenuItem'
 *             examples:
 *               success:
 *                 value:
 *                   - _id: "60d0fe4f5311236168a109c0"
 *                     name: "Pasta Carbonara"
 *                     description: "Creamy pasta with bacon and egg yolk."
 *                     price: 18.50
 *                     category: "Main Course"
 *                     image: "https://example.com/carbonara.jpg"
 *                     entityId: "60d0fe4f5311236168a109c1"
 *                     isAvailable: true
 *                   - _id: "60d0fe4f5311236168a109c2"
 *                     name: "Margherita Pizza"
 *                     description: "Classic pizza with tomato, mozzarella, and basil."
 *                     price: 15.00
 *                     category: "Main Course"
 *                     entityId: "60d0fe4f5311236168a109c1"
 *                     isAvailable: true
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Unauthorized:
 *                 value:
 *                   success: false
 *                   message: Unauthorized - No token provided or token is invalid
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InternalServerError:
 *                 value:
 *                   success: false
 *                   message: Internal server error
 *     x-code-samples:
 *       - lang: "JavaScript"
 *         source: |
 *           fetch('/api/menuitems?entityId=60d0fe4f5311236168a109c1', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X GET "http://localhost:3000/api/menuitems?entityId=60d0fe4f5311236168a109c1" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.post(
  '/menuitems',
  [
    validateRequiredFields(['name', 'price', 'category', 'entityId']),
    validateObjectId('entityId', 'Invalid Restaurant ID')
  ],
  createMenuItem
);

router.get('/menuitems', getMenuItems);

/**
 * @swagger
 * /menuitems/{id}:
 *   get:
 *     summary: Get menu item by ID
 *     tags: [Menu]
 *     description: Retrieves a single menu item by its ID.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the menu item to retrieve.
 *     responses:
 *       200:
 *         description: Menu item details.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/MenuItem'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   name: "Pasta Carbonara"
 *                   description: "Creamy pasta with bacon and egg yolk."
 *                   price: 18.50
 *                   category: "Main Course"
 *                   image: "https://example.com/carbonara.jpg"
 *                   entityId: "60d0fe4f5311236168a109c1"
 *                   isAvailable: true
 *                   createdAt: "2025-11-01T10:00:00.000Z"
 *                   updatedAt: "2025-11-01T10:00:00.000Z"
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Unauthorized:
 *                 value:
 *                   success: false
 *                   message: Unauthorized - No token provided or token is invalid
 *       403:
 *         description: Forbidden
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - You do not have permission to access this menu item
 *       404:
 *         description: Menu item not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Menu item not found
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InternalServerError:
 *                 value:
 *                   success: false
 *                   message: Internal server error
 *     x-code-samples:
 *       - lang: "JavaScript"
 *         source: |
 *           fetch('/api/menuitems/60d0fe4f5311236168a109c0', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X GET "http://localhost:3000/api/menuitems/60d0fe4f5311236168a109c0" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 *   put:
 *     summary: Update menu item
 *     tags: [Menu]
 *     description: Updates an existing menu item by its ID.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the menu item to update.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string, example: "Updated Pasta Carbonara" }
 *               description: { type: string, example: "Creamy pasta with smoked bacon and egg yolk." }
 *               price: { type: number, format: float, example: 19.99 }
 *               category: { type: string, enum: [Appetizer, Main Course, Dessert, Drink, Other], example: "Main Course" }
 *               image: { type: string, example: "https://example.com/new_carbonara.jpg" }
 *               isAvailable: { type: boolean, example: false }
 *     responses:
 *       200:
 *         description: Menu item updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/MenuItem'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   name: "Updated Pasta Carbonara"
 *                   description: "Creamy pasta with smoked bacon and egg yolk."
 *                   price: 19.99
 *                   category: "Main Course"
 *                   image: "https://example.com/new_carbonara.jpg"
 *                   entityId: "60d0fe4f5311236168a109c1"
 *                   isAvailable: false
 *                   createdAt: "2025-11-01T10:00:00.000Z"
 *                   updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Invalid input.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Invalid price for menu item
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Unauthorized:
 *                 value:
 *                   success: false
 *                   message: Unauthorized - No token provided or token is invalid
 *       403:
 *         description: Forbidden
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - You do not have permission to update this menu item
 *       404:
 *         description: Menu item not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Menu item not found
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InternalServerError:
 *                 value:
 *                   success: false
 *                   message: Internal server error
 *     x-code-samples:
 *       - lang: "JavaScript"
 *         source: |
 *           fetch('/api/menuitems/60d0fe4f5311236168a109c0', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               name: "Updated Pasta Carbonara",
 *               price: 19.99,
 *               isAvailable: false
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X PUT "http://localhost:3000/api/menuitems/60d0fe4f5311236168a109c0" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"name": "Updated Pasta Carbonara", "price": 19.99, "isAvailable": false}'
 *   delete:
 *     summary: Delete menu item
 *     tags: [Menu]
 *     description: Deletes a menu item by its ID.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the menu item to delete.
 *     responses:
 *       200:
 *         description: Menu item deleted successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Menu item deleted successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Menu item deleted successfully"
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Unauthorized:
 *                 value:
 *                   success: false
 *                   message: Unauthorized - No token provided or token is invalid
 *       403:
 *         description: Forbidden
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - You do not have permission to delete this menu item
 *       404:
 *         description: Menu item not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Menu item not found
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InternalServerError:
 *                 value:
 *                   success: false
 *                   message: Internal server error
 *     x-code-samples:
 *       - lang: "JavaScript"
 *         source: |
 *           fetch('/api/menuitems/60d0fe4f5311236168a109c0', {
 *             method: 'DELETE',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X DELETE "http://localhost:3000/api/menuitems/60d0fe4f5311236168a109c0" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router
  .route('/menuitems/:id')
  .get(validateMenuItemId, getMenuItemById)
  .put(
    [
      validateMenuItemId,
      validateRequiredFields(['name', 'price', 'category'])
    ],
    updateMenuItem
  )
  .delete(validateMenuItemId, deleteMenuItem);

module.exports = router;
