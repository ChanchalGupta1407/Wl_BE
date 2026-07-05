const swaggerAutogen = require('swagger-autogen')({ openapi: '3.0.0' });
const path = require('path');

// 1. Get our existing configuration (JSDocs + Mongoose Schemas)
const swaggerSpec = require('../src/config/swagger'); 

// 2. Give autogen the base info, but hide the existing paths so it doesn't overwrite them blindly
const doc = {
  ...swaggerSpec,
  paths: {} // Autogen will fill this with newly discovered paths
};

// 3. Define the output file and entry point for Express routes
const outputFile = path.join(__dirname, '../src/config/swagger-output.json');
const endpointsFiles = [path.join(__dirname, '../src/app.js')];

// 4. Generate the combined swagger JSON
console.log('[Swagger] Generating swagger-output.json...');
swaggerAutogen(outputFile, endpointsFiles, doc).then(() => {
  const fs = require('fs');
  // Read the generated file
  const generated = JSON.parse(fs.readFileSync(outputFile, 'utf8'));
  
  // Deep merge paths: Prioritize JSDoc over auto-generated
  const mergedPaths = { ...generated.paths };
  for (const pathKey in swaggerSpec.paths) {
    if (!mergedPaths[pathKey]) {
      mergedPaths[pathKey] = swaggerSpec.paths[pathKey];
    } else {
      mergedPaths[pathKey] = {
        ...mergedPaths[pathKey],
        ...swaggerSpec.paths[pathKey] // JSDoc method overrides autogen method
      };
    }
  }
  
  generated.paths = mergedPaths;
  fs.writeFileSync(outputFile, JSON.stringify(generated, null, 2));

  console.log(`[Swagger] Generation complete and merged with JSDocs: ${outputFile}`);
});
