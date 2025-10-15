const Handlebars = require('handlebars');
const fs = require('fs').promises;
const path = require('path');
const logger = require('./logger');

const templates = {}; // Cache for compiled templates

const loadTemplate = async (templateName) => {
  if (templates[templateName]) {
    return templates[templateName];
  }

  try {
    const templatePath = path.join(__dirname, '../templates', `${templateName}.hbs`);
    const templateContent = await fs.readFile(templatePath, 'utf8');
    const compiledTemplate = Handlebars.compile(templateContent);
    templates[templateName] = compiledTemplate;
    return compiledTemplate;
  } catch (error) {
    logger.error(`Error loading template ${templateName}:`, error);
    throw new Error(`Failed to load template: ${templateName}`);
  }
};

const renderTemplate = async (templateName, data) => {
  try {
    const compiledTemplate = await loadTemplate(templateName);
    return compiledTemplate(data);
  } catch (error) {
    logger.error(`Error rendering template ${templateName}:`, error);
    throw new Error(`Failed to render template: ${templateName}`);
  }
};

module.exports = {
  renderTemplate,
};
