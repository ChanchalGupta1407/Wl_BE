const express = require('express');
const router = express.Router();
const { validateObjectId, validateEntityId } = require('../middlewares/validators');
const { validateRequiredFields } = require('../utils/validationHelpers');
const {
  addTables,
  getTablesByEntity,
  deleteTableById,
  getTableByNumber,
  updateTableForRestaurant,
  getAvailableTables,
} = require('../controllers/tables');

// Reusable validators
// Using validateEntityId directly from validators
const validateTableId = validateObjectId('tableId', 'Invalid Table ID');

/**
 * @swagger
 * tags:
 *   name: Table Management
 *   description: API for managing tables within entities
 */

/**
 * @swagger
 * /tables/{entityId}:
 *   post:
 *     summary: Add new tables to an entity
 *     tags: [Table Management]
 *     description: Allows an entity manager to add one or more new tables to their entity.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the entity to add tables to.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - tables
 *             properties:
 *               tables:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required:
 *                     - table_no
 *                     - capacity
 *                   properties:
 *                     table_no:
 *                       type: string
 *                       description: The table number or name.
 *                       example: "T1"
 *                     capacity:
 *                       type: number
 *                       description: Seating capacity of the table.
 *                       example: 4
 *                     isAvailable:
 *                       type: boolean
 *                       description: Whether the table is currently available.
 *                       example: true
 *                     table_type:
 *                       type: string
 *                       description: Type of table (e.g., 'indoor', 'outdoor', 'booth').
 *                       example: "indoor"
 *     responses:
 *       201:
 *         description: Tables added successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Tables added successfully" }
 *                 tables:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Table'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Tables added successfully"
 *                   tables:
 *                     - _id: "60d0fe4f5311236168a109c0"
 *                       entityId: "60d0fe4f5311236168a109c1"
 *                       table_no: "T1"
 *                       capacity: 4
 *                       isAvailable: true
 *                       table_type: "indoor"
 *                       createdAt: "2025-11-01T10:00:00.000Z"
 *                       updatedAt: "2025-11-01T10:00:00.000Z"
 *                     - _id: "60d0fe4f5311236168a109c2"
 *                       entityId: "60d0fe4f5311236168a109c1"
 *                       table_no: "T2"
 *                       capacity: 2
 *                       isAvailable: true
 *                       table_type: "outdoor"
 *                       createdAt: "2025-11-01T10:00:00.000Z"
 *                       updatedAt: "2025-11-01T10:00:00.000Z"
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
 *                   message: "Missing required field: tables"
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Invalid table capacity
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
 *                   message: Forbidden - Access denied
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
 *           fetch('/api/tables/60d0fe4f5311236168a109c1', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               tables: [
 *                 { table_no: "T1", capacity: 4 },
 *                 { table_no: "T2", capacity: 2 }
 *               ]
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/tables/60d0fe4f5311236168a109c1" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"tables": [{"table_no": "T1", "capacity": 4}, {"table_no": "T2", "capacity": 2}]}'
 * */
router.post(
  '/tables/:entityId',
  [validateRequiredFields(['tables']), validateEntityId('entityId', 'Entity')],
  addTables,
);

/**
 * @swagger
 * /entities/{entityId}/available-tables:
 *   get:
 *     summary: Get available tables
 *     tags: [Table Management]
 *     description: Get available tables for an entity considering current bookings.
 *     parameters:
 *       - in: path
 *         name: entityId
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: date
 *         schema:
 *           type: string
 *       - in: query
 *         name: startTime
 *         schema:
 *           type: string
 *       - in: query
 *         name: endTime
 *         schema:
 *           type: string
 *       - in: query
 *         name: excludeBookingId
 *         schema:
 *           type: string
 *       - in: query
 *         name: startDateIso
 *         schema:
 *           type: string
 *       - in: query
 *         name: endDateIso
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Available tables fetched successfully.
 *       400:
 *         description: Bad Request.
 */
router.get(
  '/entities/:entityId/available-tables',
  validateEntityId('entityId', 'Entity'),
  getAvailableTables,
);

/**
 * @swagger
 * /tables/search:
 *   get:
 *     summary: Search for tables by number
 *     tags: [Table Management]
 *     description: Searches for tables within an entity by table number. Requires entityId in query.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: entityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the entity to search tables within.
 *       - in: query
 *         name: table_no
 *         schema:
 *           type: string
 *         description: The table number to search for.
 *         example: "T1"
 *     responses:
 *       200:
 *         description: A list of tables matching the search criteria.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Table'
 *             examples:
 *               success:
 *                 value:
 *                   - _id: "60d0fe4f5311236168a109c0"
 *                     entityId: "60d0fe4f5311236168a109c1"
 *                     table_no: "T1"
 *                     capacity: 4
 *                     isAvailable: true
 *                     table_type: "indoor"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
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
 *                   message: Forbidden - Access denied
 *       404:
 *         description: Entity not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Entity not found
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
 *           fetch('/api/tables/search?entityId=60d0fe4f5311236168a109c1&table_no=T1', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/tables/search?entityId=60d0fe4f5311236168a109c1&table_no=T1" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get('/tables/search', getTableByNumber);

/**
 * @swagger
 * /tables/{entityId}:
 *   get:
 *     summary: Get all tables for an entity
 *     tags: [Table Management]
 *     description: Retrieves a list of all tables associated with a specific entity.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the entity to retrieve tables for.
 *     responses:
 *       200:
 *         description: A list of tables.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Table'
 *             examples:
 *               success:
 *                 value:
 *                   - _id: "60d0fe4f5311236168a109c0"
 *                     entityId: "60d0fe4f5311236168a109c1"
 *                     table_no: "T1"
 *                     capacity: 4
 *                     isAvailable: true
 *                     table_type: "indoor"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *                   - _id: "60d0fe4f5311236168a109c2"
 *                     entityId: "60d0fe4f5311236168a109c1"
 *                     table_no: "T2"
 *                     capacity: 2
 *                     isAvailable: true
 *                     table_type: "outdoor"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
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
 *                   message: Forbidden - Access denied
 *       404:
 *         description: Entity not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Entity not found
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
 *           fetch('/api/tables/60d0fe4f5311236168a109c1', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/tables/60d0fe4f5311236168a109c1" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get('/tables/:entityId', validateEntityId('entityId', 'Entity'), getTablesByEntity);

/**
 * @swagger
 * /tables/{tableId}:
 *   put:
 *     summary: Update a table
 *     tags: [Table Management]
 *     description: Updates details of a specific table by its ID.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: tableId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the table to update.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               table_no:
 *                 type: string
 *                 description: The updated table number or name.
 *                 example: "T1-Updated"
 *               capacity:
 *                 type: number
 *                 description: Updated seating capacity of the table.
 *                 example: 6
 *               isAvailable:
 *                 type: boolean
 *                 description: Updated availability status of the table.
 *                 example: false
 *               table_type:
 *                 type: string
 *                 description: Updated type of table.
 *                 example: "outdoor"
 *     responses:
 *       200:
 *         description: Table updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Table'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   entityId: "60d0fe4f5311236168a109c1"
 *                   table_no: "T1-Updated"
 *                   capacity: 6
 *                   isAvailable: false
 *                   table_type: "outdoor"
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
 *                   message: Invalid capacity value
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
 *                   message: Forbidden - Access denied
 *       404:
 *         description: Table not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Table not found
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
 *           fetch('/api/tables/60d0fe4f5311236168a109c0', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               table_no: "T1-Updated",
 *               capacity: 6,
 *               isAvailable: false
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/tables/60d0fe4f5311236168a109c0" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"table_no": "T1-Updated", "capacity": 6, "isAvailable": false}'
 *   delete:
 *     summary: Delete a table
 *     tags: [Table Management]
 *     description: Deletes a specific table by its ID.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: tableId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the table to delete.
 *     responses:
 *       200:
 *         description: Table deleted successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Table deleted successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Table deleted successfully"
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
 *                   message: Forbidden - Access denied
 *       404:
 *         description: Table not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Table not found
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
 *           fetch('/api/tables/60d0fe4f5311236168a109c0', {
 *             method: 'DELETE',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X DELETE "http://localhost:3000/api/tables/60d0fe4f5311236168a109c0" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 */
router
  .route('/tables/:tableId')
  .put(validateTableId, updateTableForRestaurant)
  .delete(validateTableId, deleteTableById);

module.exports = router;
