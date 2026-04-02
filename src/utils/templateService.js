const Handlebars = require('handlebars');
const fs = require('fs').promises;
const path = require('path');
const logger = require('./logger');

const templates = {}; // Cache for compiled templates
const shouldCacheTemplates = process.env.NODE_ENV === 'production';

// Helper to load and compile a template file
const getCompiledTemplate = async (templateName) => {
  if (shouldCacheTemplates && templates[templateName]) {
    return templates[templateName];
  }

  try {
    const templatePath = path.join(__dirname, '../templates', `${templateName}.hbs`);
    const templateContent = await fs.readFile(templatePath, 'utf8');
    const compiledTemplate = Handlebars.compile(templateContent);
    if (shouldCacheTemplates) {
      templates[templateName] = compiledTemplate;
    }
    return compiledTemplate;
  } catch (error) {
    logger.error(`Error loading template ${templateName}:`, error);
    throw new Error(`Failed to load template: ${templateName}`);
  }
};

const renderTemplate = async (templateName, data) => {
  try {
    // 1. Render the main body content
    const compiledBodyTemplate = await getCompiledTemplate(templateName);
    const bodyContent = compiledBodyTemplate(data);

    // 2. Render the layout, passing the body content into it
    // Note: We don't cache the layout compilation with the body injection because the layout itself is static, 
    // but we need to inject the dynamic body.
    // Actually, we can compile the layout once, and pass 'body' as a variable.
    const compiledLayoutTemplate = await getCompiledTemplate('layout');
    
    // Merge data so layout has access to global vars like logo, year, etc.
    // content is passed as 'body'
    const finalHtml = compiledLayoutTemplate({
      ...data,
      body: bodyContent,
    });

    return finalHtml;
  } catch (error) {
    logger.error(`Error rendering template ${templateName}:`, error);
    throw new Error(`Failed to render template: ${templateName}`);
  }
};

module.exports = {
  renderTemplate,
};
