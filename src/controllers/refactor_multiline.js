const fs = require('fs');
const path = '/home/hepond/Projects/WL/workleisure_restaurant_BE/src/controllers/communityController.js';

let content = fs.readFileSync(path, 'utf8');

content = content.replace(/return res\.status\((\d{3})\)\.json\(\{([\s\S]*?)\}\);/g, (match, status, innerObj) => {
    // Determine if success is true or false
    const isSuccess = /success:\s*true/.test(innerObj);
    const messageMatch = innerObj.match(/message:\s*(['"`][^'"`]*['"`])/);
    const message = messageMatch ? messageMatch[1] : "'Success'";
    
    // We want to construct either success() or error()
    if (!isSuccess) {
        return `return error(res, ${status}, ${message});`;
    } else {
        // Find data property if it exists. Note that the object could have multiple properties.
        // It's safer to extract everything except success and message into a data object.
        // But since this is a simple regex, let's just grab the whole inner string, remove success and message
        let dataStr = innerObj.replace(/success:\s*true,?\s*/, '').replace(/message:\s*['"`][^'"`]*['"`],?\s*/, '').trim();
        
        // Remove trailing commas
        dataStr = dataStr.replace(/,\s*$/, '');
        
        if (dataStr) {
            return `return success(res, ${status}, ${message}, { ${dataStr} });`;
        } else {
            return `return success(res, ${status}, ${message});`;
        }
    }
});

fs.writeFileSync(path, content, 'utf8');
console.log("Refactoring complete");
