const fs = require('fs');
const path = '/home/hepond/Projects/WL/workleisure_restaurant_BE/src/controllers/communityController.js';

let content = fs.readFileSync(path, 'utf8');

// Ensure import exists
if (!content.includes('const { success, error } = require(')) {
    content = content.replace(/(const logger = require\([^)]+\);)/, "$1\nconst { success, error } = require('../utils/responseHandler');");
}

// 1. error without data
content = content.replace(/return res\.status\((\d{3})\)\.json\(\{[\s\n]*success:\s*false,[\s\n]*message:\s*(['"`].*?['"`])[\s\n]*\}\)/g, "return error(res, $1, $2)");

// 2. success with data only
content = content.replace(/return res\.status\((\d{3})\)\.json\(\{[\s\n]*success:\s*true,[\s\n]*data:\s*(.*?)[\s\n]*\}\)/g, "return success(res, $1, 'Success', { data: $2 })");

// 3. success with message only
content = content.replace(/return res\.status\((\d{3})\)\.json\(\{[\s\n]*success:\s*true,[\s\n]*message:\s*(['"`].*?['"`])[\s\n]*\}\)/g, "return success(res, $1, $2)");

// 4. success with count and data
content = content.replace(/return res\.status\((\d{3})\)\.json\(\{[\s\n]*success:\s*true,[\s\n]*count:\s*(.*?),[\s\n]*data:\s*(.*?)[\s\n]*\}\)/g, "return success(res, $1, 'Success', { count: $2, data: $3 })");

// 5. some errors without 'return'
content = content.replace(/res\.status\((\d{3})\)\.json\(\{[\s\n]*success:\s*false,[\s\n]*message:\s*(['"`].*?['"`])[\s\n]*\}\)/g, "error(res, $1, $2)");

fs.writeFileSync(path, content, 'utf8');
console.log("Refactoring complete");
