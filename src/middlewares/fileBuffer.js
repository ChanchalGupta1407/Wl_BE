const multer = require("multer");
const storage = multer.memoryStorage();

const  fileBuffer= multer({ storage });

module.exports = fileBuffer;