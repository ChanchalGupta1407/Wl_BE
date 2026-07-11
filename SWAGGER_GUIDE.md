# 📖 Swagger Documentation Guide

This guide explains how the API documentation is generated for the Workleisure Restaurant Backend. We use a **Hybrid Approach** that combines the raw automation power of `swagger-autogen` and `mongoose` with the high-fidelity detail of standard `swagger-jsdoc`.

## ⚙️ How It Works (The Hybrid Approach)

Your Swagger documentation is built from three layers, which are automatically merged into `src/config/swagger-output.json` every time the server starts:

1. **Mongoose Schemas (Fully Automated)**
   - All models in `/src/models/*.js` are automatically parsed on startup.
   - You **do not** need to write `/** @swagger components: schemas: ... */` boilerplate in your model files. The system automatically converts your raw Mongoose Schemas into Swagger definitions (e.g., `#/components/schemas/User`).

2. **Route JSDocs (High Fidelity)**
   - For detailed routes (especially those requiring complex security tokens like `Bearer`, or multiple JSON payload examples), we use standard JSDoc comments (`/** @swagger */`).
   - If a route is defined in a JSDoc block, it will **override** any auto-generated definitions for that specific route.

3. **Swagger-Autogen (Fallback Discovery)**
   - `swagger-autogen` scans your raw Express router (`src/app.js`).
   - If it discovers an endpoint that you have *not* documented with a JSDoc block, it will automatically document its method, path, and path parameters, and place it under the `default` tag.

---

## 🛠️ Development Workflow

### Starting the Server
Simply run:
```bash
npm run dev
```
Nodemon is configured to run the `npm run swagger` script automatically before starting the server. This ensures `src/config/swagger-output.json` is always perfectly in sync with your latest code changes.

### Adding a New Model
1. Create your new Mongoose model in `src/models/`.
2. Do nothing else! It will instantly appear under the "Schemas" section at the bottom of your Swagger UI on the next restart.

### Adding a New Route
When you add a new endpoint, you have two choices for how to document it:

#### Option A: Quick & Automated (For simple routes)
If you just want the route to appear in the UI quickly without writing massive JSDoc blocks, let `swagger-autogen` find it. To assign it to a category, simply add a tiny inline comment *inside* your controller or route handler:

```javascript
router.get('/ping', (req, res) => {
    // #swagger.tags = ['Utility']
    // #swagger.summary = "Health check endpoint"
    res.status(200).send("Pong");
});
```

#### Option B: Detailed JSDoc (For complex/public routes)
If the route requires detailed JSON body examples, exact error payload schemas, or specific security authorization parameters (like a Bearer token), write a standard JSDoc block above the route:

```javascript
/**
 * @swagger
 * /api/new-route:
 *   post:
 *     summary: A detailed route
 *     tags: [Custom Category]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/User'
 *     responses:
 *       200:
 *         description: Success
 */
router.post('/new-route', controllerLogic);
```

---

## 🚨 Troubleshooting

- **"swagger and openapi fields cannot be present in the same Swagger..."**
  This happens if there is a version mismatch. We force `swagger-autogen` to use OpenAPI 3.0.0 (configured in `scripts/generate-swagger.js`).
- **Nodemon is stuck in an infinite restart loop!**
  Nodemon is explicitly configured in `package.json` to ignore the generated `src/config/swagger-output.json` file. If the loop returns, verify that the `--ignore` flag is still in your `npm run dev` script.
- **My JSDoc changes aren't showing up!**
  Make sure your JSDoc block has the exact same path and method (e.g., `/api/users` and `get`) as the actual Express route. If they match, the deep-merge algorithm in `scripts/generate-swagger.js` will correctly apply your JSDoc over the auto-generated stub.
