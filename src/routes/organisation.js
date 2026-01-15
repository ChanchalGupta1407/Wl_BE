const express = require('express');
const {
  createOrganisation,
  getMyOrganisation,
  updateOrganisationProfile,
  inviteEmployee,
  addEmployeeToOrganisation,
  getOrganisationEmployees,
  updateOrganisationEmployee,
  removeOrganisationEmployee,
  resendEmployeeVerification,
  getOrganisationDashboardStats,
  updateEmployeeBlockStatus,
} = require('../controllers/organisation');

const router = express.Router();

/**
 * @swagger
 * tags:
 *   name: Organisation
 *   description: API for managing organisations and their employees
 */

/**
@swagger
 * /organisation:
 *   post:
 *     summary: Create a new organisation
 *     tags: [Organisation]
 *     description: Allows a user to create a new organisation.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - companyName
 *               - email
 *               - contact_no
 *             properties:
 *               companyName: { type: string, example: "My New Company" }
 *               email: { type: string, format: email, example: "contact@mynewcompany.com" }
 *               contact_no: { type: string, example: "+919876543210" }
 *               companyType: { type: string, example: "Tech Startup" }
 *               gstNumber: { type: string, example: "22AAAAA0000A1Z5" }
 *               website: { type: string, format: url, example: "https://www.mynewcompany.com" }
 *               linkedin: { type: string, format: url, example: "https://www.linkedin.com/company/mynewcompany" }
 *               instagram: { type: string, format: url, example: "https://www.instagram.com/mynewcompany" }
 *               profileImage: { type: string, example: "https://example.com/company_logo.jpg" }
 *               address: { type: string, description: "ID of the associated address", example: "60d0fe4f5311236168a109c0" }
 *     responses:
 *       201:
 *         description: Organisation created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Organisation'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   companyName: "My New Company"
 *                   email: "contact@mynewcompany.com"
 *                   contact_no: "+919876543210"
 *                   companyType: "Tech Startup"
 *                   gstNumber: "22AAAAA0000A1Z5"
 *                   website: "https://www.mynewcompany.com"
 *                   linkedin: "https://www.linkedin.com/company/mynewcompany"
 *                   instagram: "https://www.instagram.com/mynewcompany"
 *                   profileImage: "https://example.com/company_logo.jpg"
 *                   address: "60d0fe4f5311236168a109c1"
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
 *                   message: "Missing required fields: companyName, email, contact_no"
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Invalid email format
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
 *           fetch('/api/organisations', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               companyName: "My New Company",
 *               email: "contact@mynewcompany.com",
 *               contact_no: "+919876543210"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/organisations" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"companyName": "My New Company", "email": "contact@mynewcompany.com", "contact_no": "+919876543210"}'
 */
router.post('/', createOrganisation);



/**
 * @swagger
 * /organisation/my-organisation:
 *   get:
 *     summary: Get my organisation details
 *     tags: [Organisation]
 *     description: Retrieves the details of the organisation associated with the authenticated user.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Organisation details retrieved successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Organisation'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   companyName: "My New Company"
 *                   email: "contact@mynewcompany.com"
 *                   contact_no: "+919876543210"
 *                   companyType: "Tech Startup"
 *                   gstNumber: "22AAAAA0000A1Z5"
 *                   website: "https://www.mynewcompany.com"
 *                   linkedin: "https://www.linkedin.com/company/mynewcompany"
 *                   instagram: "https://www.instagram.com/mynewcompany"
 *                   profileImage: "https://example.com/company_logo.jpg"
 *                   address: "60d0fe4f5311236168a109c1"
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
 *       404:
 *         description: Organisation not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Organisation not found for this user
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
 *           fetch('/api/organisations/my-organisation', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/organisations/my-organisation" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 */
router.get('/my-organisation', getMyOrganisation);

/**
 * @swagger
 * /organisation/{organisationId}/profile:
 *   put:
 *     summary: Update organisation profile
 *     tags: [Organisation]
 *     description: Updates the profile details of a specific organisation.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: organisationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the organisation to update.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               companyName: { type: string, example: "Updated Company Name" }
 *               email: { type: string, format: email, example: "updated@mynewcompany.com" }
 *               contact_no: { type: string, example: "+919988776655" }
 *               # Add other updatable profile fields here
 *     responses:
 *       200:
 *         description: Organisation profile updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Organisation'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   companyName: "Updated Company Name"
 *                   email: "updated@mynewcompany.com"
 *                   contact_no: "+91998876655"
 *                   companyType: "Tech Startup"
 *                   gstNumber: "22AAAAA0000A1Z5"
 *                   website: "https://www.mynewcompany.com"
 *                   linkedin: "https://www.linkedin.com/company/mynewcompany"
 *                   instagram: "https://www.instagram.com/mynewcompany"
 *                   profileImage: "https://example.com/company_logo.jpg"
 *                   address: "60d0fe4f5311236168a109c1"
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
 *                   message: Invalid email format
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
 *                   message: Forbidden - You do not have permission to update this organisation
 *       404:
 *         description: Organisation or User not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               OrganisationNotFound:
 *                 value:
 *                   success: false
 *                   message: Organisation not found
 *               UserNotFound:
 *                 value:
 *                   success: false
 *                   message: User with this email not found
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
 *           fetch('/api/organisations/60d0fe4f5311236168a109c0/profile', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               companyName: "Updated Company Name",
 *               email: "updated@mynewcompany.com"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/organisations/60d0fe4f5311236168a109c0/profile" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"companyName": "Updated Company Name", "email": "updated@mynewcompany.com"}'
*/

router.put('/:organisationId/profile', updateOrganisationProfile);

/**
 * @swagger
 * /organisation/{organisationId}/employees/invite:
 *   post:
 *     summary: Invite an employee to the organisation
 *     tags: [Organisation]
 *     description: Sends an invitation to a user to join the organisation as an employee.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: organisationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the organisation.
 *       - in: path
 *         name: employeeId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the employee to update.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               role: { type: string, enum: [entity_manager, professional], example: "professional" }
 *               # Add other updatable employee fields here
 *     responses:
 *       200:
 *         description: Employee details updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/User'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   name: "John Doe"
 *                   email: "john.doe@example.com"
 *                   role: "professional"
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
 *                   message: Invalid role provided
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
 *                   message: Forbidden - You do not have permission to update this employee
 *       404:
 *         description: Organisation or Employee not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               OrganisationNotFound:
 *                 value:
 *                   success: false
 *                   message: Organisation not found
 *               EmployeeNotFound:
 *                 value:
 *                   success: false
 *                   message: Employee not found in this organisation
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
 *           fetch('/api/organisations/60d0fe4f5311236168a109c0/employees/60d0fe4f5311236168a109c1', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               role: "professional"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/organisations/60d0fe4f5311236168a109c0/employees/60d0fe4f5311236168a109c1" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"role": "professional"}'
*/

router.put('/:organisationId/profile', updateOrganisationProfile);

/**
 * @swagger
 * /organisation/{organisationId}/employees/invite:
 *   post:
 *     summary: Invite an employee to the organisation
 *     tags: [Organisation]
 *     description: Sends an invitation to a user to join the organisation as an employee.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: organisationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the organisation.
 *       - in: path
 *         name: employeeId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the employee to update.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               role: { type: string, enum: [entity_manager, professional], example: "professional" }
 *               # Add other updatable employee fields here
 *     responses:
 *       200:
 *         description: Invitation sent successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Invitation sent successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Invitation sent successfully"
 *       400:
 *         description: Bad Request - Invalid input or user already an employee.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Invalid email format
 *               AlreadyEmployee:
 *                 value:
 *                   success: false
 *                   message: User is already an employee of this organisation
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
 *                   message: Forbidden - You do not have permission to update this employee
 *       404:
 *         description: Organisation or Employee not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               OrganisationNotFound:
 *                 value:
 *                   success: false
 *                   message: Organisation not found
 *               EmployeeNotFound:
 *                 value:
 *                   success: false
 *                   message: Employee not found in this organisation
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
 *           fetch('/api/organisations/60d0fe4f5311236168a109c0/employees/invite', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               email: "employee@example.com",
 *               role: "professional"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/organisations/60d0fe4f5311236168a109c0/employees/invite" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"email": "employee@example.com", "role": "professional"}'
*/

router.post('/:organisationId/employees/invite', inviteEmployee);

/**
 * @swagger
 * /organisation/{organisationId}/employees:
 *   post:
 *     summary: Add an employee to the organisation
 *     tags: [Organisation]
 *     description: Adds an existing user as an employee to the organisation.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: organisationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the organisation.
 *       - in: path
 *         name: employeeId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the employee to update.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               role: { type: string, enum: [entity_manager, professional], example: "professional" }
 *               # Add other updatable employee fields here
 *     responses:
 *       200:
 *         description: Invitation sent successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Invitation sent successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Invitation sent successfully"
 *       400:
 *         description: Bad Request - Invalid input or user already an employee.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Invalid email format
 *               AlreadyEmployee:
 *                 value:
 *                   success: false
 *                   message: User is already an employee of this organisation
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
 *                   message: Forbidden - You do not have permission to update this employee
 *       404:
 *         description: Organisation or Employee not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               OrganisationNotFound:
 *                 value:
 *                   success: false
 *                   message: Organisation not found
 *               EmployeeNotFound:
 *                 value:
 *                   success: false
 *                   message: Employee not found in this organisation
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
 *           fetch('/api/organisations/60d0fe4f5311236168a109c0/employees/invite', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               email: "employee@example.com",
 *               role: "professional"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/organisations/60d0fe4f5311236168a109c0/employees/invite" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"email": "employee@example.com", "role": "professional"}'
*/

router.post('/:organisationId/employees/invite', inviteEmployee);

/**
 * @swagger
 * /organisation/{organisationId}/employees:
 *   post:
 *     summary: Add an employee to the organisation
 *     tags: [Organisation]
 *     description: Adds an existing user as an employee to the organisation.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: organisationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the organisation.
 *       - in: path
 *         name: employeeId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the employee to update.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               role: { type: string, enum: [entity_manager, professional], example: "professional" }
 *               # Add other updatable employee fields here
 *     responses:
 *       200:
 *         description: Invitation sent successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Invitation sent successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Invitation sent successfully"
 *       400:
 *         description: Bad Request - Invalid input or user already an employee.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Invalid email format
 *               AlreadyEmployee:
 *                 value:
 *                   success: false
 *                   message: User is already an employee of this organisation
 *               InvalidUser:
 *                 value:
 *                   success: false
 *                   message: Invalid user ID provided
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
 *                   message: Forbidden - You do not have permission to update this employee
 *       404:
 *         description: Organisation or Employee not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               OrganisationNotFound:
 *                 value:
 *                   success: false
 *                   message: Organisation not found
 *               EmployeeNotFound:
 *                 value:
 *                   success: false
 *                   message: Employee not found in this organisation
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
 *   get:
 *     summary: Get organisation employees
 *     tags: [Organisation]
 *     description: Retrieves a list of all employees belonging to a specific organisation.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: organisationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the organisation.
 *       - in: path
 *         name: employeeId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the employee to update.
 *     responses:
 *       200:
 *         description: A list of employees.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/User'
 *             examples:
 *               success:
 *                 value:
 *                   - _id: "60d0fe4f5311236168a109c0"
 *                     name: "John Doe"
 *                     email: "john.doe@example.com"
 *                     role: "professional"
 *                   - _id: "60d0fe4f5311236168a109c1"
 *                     name: "Jane Smith"
 *                     email: "jane.smith@example.com"
 *                     role: "entity_manager"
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
 *                   message: Forbidden - You do not have permission to view employees of this organisation
 *       404:
 *         description: Organisation or Employee not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               OrganisationNotFound:
 *                 value:
 *                   success: false
 *                   message: Organisation not found
 *               EmployeeNotFound:
 *                 value:
 *                   success: false
 *                   message: Employee not found in this organisation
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
 *           fetch('/api/organisations/60d0fe4f5311236168a109c0/employees', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/organisations/60d0fe4f5311236168a109c0/employees" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
*/

router
  .route('/:organisationId/employees')
  .post(addEmployeeToOrganisation)
  .get(getOrganisationEmployees);

/**
 * @swagger
 * /organisation/{organisationId}/employees/{employeeId}:
 *   put:
 *     summary: Update organisation employee details
 *     tags: [Organisation]
 *     description: Updates details of a specific employee within an organisation.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: organisationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the organisation.
 *       - in: path
 *         name: employeeId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the employee to update.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               role: { type: string, enum: [entity_manager, professional], example: "professional" }
 *               # Add other updatable employee fields here
 *     responses:
 *       200:
 *         description: Employee details updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/User'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   name: "John Doe"
 *                   email: "john.doe@example.com"
 *                   role: "professional"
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
 *                   message: Invalid role provided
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
 *                   message: Forbidden - You do not have permission to update this employee
 *       404:
 *         description: Organisation or Employee not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               OrganisationNotFound:
 *                 value:
 *                   success: false
 *                   message: Organisation not found
 *               EmployeeNotFound:
 *                 value:
 *                   success: false
 *                   message: Employee not found in this organisation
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
 *           fetch('/api/organisations/60d0fe4f5311236168a109c0/employees/60d0fe4f5311236168a109c1', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               role: "professional"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/organisations/60d0fe4f5311236168a109c0/employees/60d0fe4f5311236168a109c1" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"role": "professional"}'
*/

router
  .route('/:organisationId/employees/:employeeId')
  .put(updateOrganisationEmployee)
  .delete(removeOrganisationEmployee);

/**
 * @swagger
 * /organisation/{organisationId}/dashboard-stats:
 *   get:
 *     summary: Get organisation dashboard statistics
 *     tags: [Organisation]
 *     description: Retrieves dashboard statistics for a specific organisation.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: organisationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the organisation.
 *     responses:
 *       200:
 *         description: Organisation dashboard statistics.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: object
 *                   properties:
 *                     totalEmployees: { type: number, example: 10 }
 *                     activeBookings: { type: number, example: 5 }
 *                     pendingBookings: { type: number, example: 2 }
 *                     totalRevenue: { type: number, example: 15000.00 }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   data:
 *                     totalEmployees: 10
 *                     activeBookings: 5
 *                     pendingBookings: 2
 *                     totalRevenue: 15000.00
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
 *                   message: Forbidden - You do not have permission to view dashboard statistics for this organisation
 *       404:
 *         description: Organisation not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Organisation not found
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
 *           fetch('/api/organisations/60d0fe4f5311236168a109c0/dashboard-stats', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/organisations/60d0fe4f5311236168a109c0/dashboard-stats" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
*/

router.get('/:organisationId/dashboard-stats', getOrganisationDashboardStats);

/**
 * @swagger
 * /organisation/{organisationId}/employees/{employeeId}/resend-verification:
 *   post:
 *     summary: Resend employee verification email
 *     tags: [Organisation]
 *     description: Resends the verification email to an employee of the organisation.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: organisationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the organisation.
 *       - in: path
 *         name: employeeId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the employee to resend verification to.
 *     responses:
 *       200:
 *         description: Verification email resent successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Verification email resent" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Verification email resent"
 *       400:
 *         description: Bad Request - User already verified or invalid employee.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               AlreadyVerified:
 *                 value:
 *                   success: false
 *                   message: Employee is already verified
 *               InvalidEmployee:
 *                 value:
 *                   success: false
 *                   message: Invalid employee ID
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
 *                   message: Forbidden - You do not have permission to resend verification for this employee
 *       404:
 *         description: Organisation or Employee not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               OrganisationNotFound:
 *                 value:
 *                   success: false
 *                   message: Organisation not found
 *               EmployeeNotFound:
 *                 value:
 *                   success: false
 *                   message: Employee not found in this organisation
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
 *           fetch('/api/organisations/60d0fe4f5311236168a109c0/employees/60d0fe4f5311236168a109c1/resend-verification', {
 *             method: 'POST',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/organisations/60d0fe4f5311236168a109c0/employees/60d0fe4f5311236168a109c1/resend-verification" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
*/

router.post(
  '/:organisationId/employees/:employeeId/resend-verification',
  resendEmployeeVerification,
);

/**
 * @swagger
 * /organisation/{organisationId}/employees/{employeeId}/block-status:
 *   put:
 *     summary: Update employee block status
 *     tags: [Organisation]
 *     description: Blocks or unblocks an employee within the organisation.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: organisationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the organisation.
 *       - in: path
 *         name: employeeId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the employee to update block status for.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - status
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [Active, Block]
 *                 description: The new block status for the employee.
 *                 example: Block
 *     responses:
 *       200:
 *         description: Employee block status updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Employee block status updated" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Employee block status updated"
 *       400:
 *         description: Bad Request - Invalid status.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidStatus:
 *                 value:
 *                   success: false
 *                   message: Invalid status provided. Must be 'Active' or 'Block'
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
 *                   message: Forbidden - You do not have permission to update this employee's block status
 *       404:
 *         description: Organisation or Employee not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               OrganisationNotFound:
 *                 value:
 *                   success: false
 *                   message: Organisation not found
 *               EmployeeNotFound:
 *                 value:
 *                   success: false
 *                   message: Employee not found in this organisation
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
 *           fetch('/api/organisations/60d0fe4f5311236168a109c0/employees/60d0fe4f5311236168a109c1/block-status', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               status: "Block"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/organisations/60d0fe4f5311236168a109c0/employees/60d0fe4f5311236168a109c1/block-status" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"status": "Block"}'
*/

router.put(
  '/:organisationId/employees/:employeeId/block-status',
  updateEmployeeBlockStatus,
);
module.exports = router;
