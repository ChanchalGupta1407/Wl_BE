const fs = require('fs');
const path = require('path');

const controllersDir = '/home/hepond/Projects/WL/workleisure_restaurant_BE/src/controllers';
const targetFiles = [
    'adminTransactionController.js',
    'entity.js',
    'devToolsController.js',
    'notificationPreferencesController.js',
    'frontendMetricsController.js',
    'eventController.js'
];

for (const filename of targetFiles) {
    const filePath = path.join(controllersDir, filename);
    let content = fs.readFileSync(filePath, 'utf8');

    // Ensure import exists if there's any res.status call
    if (content.includes('res.status(') && !content.includes('const { success, error } = require(')) {
        // Try to insert it after the first require
        if (content.includes('require(')) {
            content = content.replace(/(const .* = require\([^)]+\);)/, "$1\nconst { success, error } = require('../utils/responseHandler');");
        } else {
            content = "const { success, error } = require('../utils/responseHandler');\n" + content;
        }
    }

    // 1. Single-line error without data
    content = content.replace(/return res\.status\((\d{3})\)\.json\(\{[\s\n]*success:\s*false,[\s\n]*message:\s*(['"`].*?['"`])[\s\n]*\}\)/g, "return error(res, $1, $2)");
    content = content.replace(/res\.status\((\d{3})\)\.json\(\{[\s\n]*success:\s*false,[\s\n]*message:\s*(['"`].*?['"`])[\s\n]*\}\)/g, "error(res, $1, $2)");

    // 2. Single-line success with data only
    content = content.replace(/return res\.status\((\d{3})\)\.json\(\{[\s\n]*success:\s*true,[\s\n]*data:\s*(.*?)[\s\n]*\}\)/g, "return success(res, $1, 'Success', { data: $2 })");
    content = content.replace(/res\.status\((\d{3})\)\.json\(\{[\s\n]*success:\s*true,[\s\n]*data:\s*(.*?)[\s\n]*\}\)/g, "success(res, $1, 'Success', { data: $2 })");

    // 3. Single-line success with message only
    content = content.replace(/return res\.status\((\d{3})\)\.json\(\{[\s\n]*success:\s*true,[\s\n]*message:\s*(['"`].*?['"`])[\s\n]*\}\)/g, "return success(res, $1, $2)");
    content = content.replace(/res\.status\((\d{3})\)\.json\(\{[\s\n]*success:\s*true,[\s\n]*message:\s*(['"`].*?['"`])[\s\n]*\}\)/g, "success(res, $1, $2)");

    // 4. Single-line success with count and data
    content = content.replace(/return res\.status\((\d{3})\)\.json\(\{[\s\n]*success:\s*true,[\s\n]*count:\s*(.*?),[\s\n]*data:\s*(.*?)[\s\n]*\}\)/g, "return success(res, $1, 'Success', { count: $2, data: $3 })");
    content = content.replace(/res\.status\((\d{3})\)\.json\(\{[\s\n]*success:\s*true,[\s\n]*count:\s*(.*?),[\s\n]*data:\s*(.*?)[\s\n]*\}\)/g, "success(res, $1, 'Success', { count: $2, data: $3 })");

    // 5. General multiline replacements for return res.status(...)
    content = content.replace(/return res\.status\((\d{3})\)\.json\(\{([\s\S]*?)\}\);/g, (match, status, innerObj) => {
        const isSuccess = /success:\s*true/.test(innerObj);
        const messageMatch = innerObj.match(/message:\s*(['"`][^'"`]*['"`])/);
        const message = messageMatch ? messageMatch[1] : "'Success'";
        
        if (!isSuccess) {
            return `return error(res, ${status}, ${message});`;
        } else {
            let dataStr = innerObj.replace(/success:\s*true,?\s*/, '').replace(/message:\s*['"`][^'"`]*['"`],?\s*/, '').trim();
            dataStr = dataStr.replace(/,\s*$/, '');
            if (dataStr) {
                return `return success(res, ${status}, ${message}, { ${dataStr} });`;
            } else {
                return `return success(res, ${status}, ${message});`;
            }
        }
    });

    // 6. General multiline replacements without return (res.status(...))
    content = content.replace(/res\.status\((\d{3})\)\.json\(\{([\s\S]*?)\}\);/g, (match, status, innerObj) => {
        const isSuccess = /success:\s*true/.test(innerObj);
        const messageMatch = innerObj.match(/message:\s*(['"`][^'"`]*['"`])/);
        const message = messageMatch ? messageMatch[1] : "'Success'";
        
        if (!isSuccess) {
            return `error(res, ${status}, ${message});`;
        } else {
            let dataStr = innerObj.replace(/success:\s*true,?\s*/, '').replace(/message:\s*['"`][^'"`]*['"`],?\s*/, '').trim();
            dataStr = dataStr.replace(/,\s*$/, '');
            if (dataStr) {
                return `success(res, ${status}, ${message}, { ${dataStr} });`;
            } else {
                return `success(res, ${status}, ${message});`;
            }
        }
    });

    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`Refactored ${filename}`);
}

console.log("All requested controllers refactored.");
