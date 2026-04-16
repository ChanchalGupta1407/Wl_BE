const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml'); // Import js-yaml
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const connectDB = require('../src/database/db');

const modelsPath = path.resolve(__dirname, '../src/models');
const outputPath = path.resolve(__dirname, '../src/config/generated-swagger-schemas.json');

const generatedSchemas = {};

// Helper function to capitalize the first letter of a string
const capitalizeFirstLetter = (string) => {
  return string.charAt(0).toUpperCase() + string.slice(1);
};

// Function to convert Mongoose type to OpenAPI type
const convertMongooseTypeToOpenApi = (mongooseType) => {
  if (!mongooseType) return { type: 'string' }; // Default to string if type is not explicitly defined

  switch (mongooseType.name) {
    case 'String':
      return { type: 'string' };
    case 'Number':
      return { type: 'number' };
    case 'Boolean':
      return { type: 'boolean' };
    case 'Date':
      return { type: 'string', format: 'date-time' };
    case 'ObjectId':
      return { type: 'string', format: 'uuid' }; // Common representation for ObjectId
    case 'Array':
      // This needs more sophisticated handling for array items,
      // for now, default to array of strings or generic objects
      return { type: 'array', items: { type: 'object' } };
    default:
      return { type: 'object' }; // Fallback for mixed types or unknown
  }
};

// Function to process a Mongoose schema and convert it to OpenAPI schema
const processMongooseSchema = (modelName, schema) => {
  const openApiSchema = {
    type: 'object',
    properties: {},
    required: [],
  };

  // Iterate over schema paths (fields)
  for (const key in schema.paths) {
    if (key === '__v' || key === '_id') continue; // Skip Mongoose internal fields

    const field = schema.paths[key];
    const openApiField = convertMongooseTypeToOpenApi(field.instance);

    // Handle nested schemas (subdocuments)
    if (field.schema) {
      openApiField.type = 'object';
      openApiField.properties = processMongooseSchema(key, field.schema).properties;
      if (processMongooseSchema(key, field.schema).required.length > 0) {
        openApiField.required = processMongooseSchema(key, field.schema).required;
      }
    } else if (field.caster) {
      // Handle arrays of subdocuments or specific types
      openApiField.type = 'array';
      if (field.caster.instance) {
        openApiField.items = convertMongooseTypeToOpenApi(field.caster.instance);
      } else if (field.caster.schema) {
        openApiField.items = {
          type: 'object',
          properties: processMongooseSchema(key, field.caster.schema).properties,
          required: processMongooseSchema(key, field.caster.schema).required,
        };
      }
    }

    openApiSchema.properties[key] = openApiField;

    if (field.isRequired) {
      openApiSchema.required.push(key);
    }
  }

  // Add _id and __v if they are typically returned by MongoDB but not explicitly in schema paths
  openApiSchema.properties._id = { type: 'string', format: 'uuid' };
  openApiSchema.properties.__v = { type: 'number' };

  return openApiSchema;
};

const generateSchemas = async () => {
  await connectDB(); // Connect to MongoDB

  const modelFiles = fs.readdirSync(modelsPath).filter((file) => file.endsWith('.js'));

  for (const file of modelFiles) {
    let modelName = path.basename(file, '.js');
    modelName = capitalizeFirstLetter(modelName); // Capitalize the model name
    try {
      const modelFilePath = path.join(modelsPath, file);
      const fileContent = fs.readFileSync(modelFilePath, 'utf8');

      // Regex to find JSDoc blocks containing @swagger and extract the YAML content
      const swaggerDocRegex = /\/\*\*[\s\S]*?@swagger\s+([\s\S]*?)\*\//g;
      let match;
      let schemaFromJSDoc = null;

      while ((match = swaggerDocRegex.exec(fileContent)) !== null) {
        const jsdocContent = match[1];
        // Clean up JSDoc asterisks and trim each line
        const cleanedContent = jsdocContent
          .split('\n')
          .map((line) => {
            return line.replace(/^\s*\*\s?/, '').trimEnd();
          })
          .join('\n')
          .trim();

        try {
          const parsedYaml = yaml.load(cleanedContent);
          if (
            parsedYaml &&
            parsedYaml.components &&
            parsedYaml.components.schemas &&
            parsedYaml.components.schemas[modelName]
          ) {
            schemaFromJSDoc = parsedYaml.components.schemas[modelName];
            break; // Found the schema for this model
          }
        } catch (yamlError) {
          console.warn(
            `Warning: Could not parse YAML in JSDoc for ${modelName} in ${file}:`,
            yamlError.message,
          );
        }
      }

      if (schemaFromJSDoc) {
        generatedSchemas[modelName] = schemaFromJSDoc;
        console.log(`Using JSDoc schema for model: ${modelName}`);
      } else {
        const model = require(modelFilePath);
        if (model.schema) {
          generatedSchemas[modelName] = processMongooseSchema(modelName, model.schema);
          console.log(`Using auto-generated schema for model: ${modelName}`);
        }
      }
    } catch (error) {
      console.error(`Error processing model ${modelName}:`, error);
    }
  }

  fs.writeFileSync(outputPath, JSON.stringify(generatedSchemas, null, 2));
  console.log(`Generated OpenAPI schemas to ${outputPath}`);

  await mongoose.disconnect(); // Disconnect from MongoDB
};

generateSchemas();
