const { S3Client } = require('@aws-sdk/client-s3');
const { Upload } = require('@aws-sdk/lib-storage');
const { PassThrough, Readable } = require('stream');
const sharp = require('sharp');

const s3Client = new S3Client({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
  maxAttempts: 3, // Retry up to 3 times
  retryDelay: (attempt) => Math.pow(2, attempt) * 1000, // Exponential backoff
});

const uploadStreamToS3 = async (fileBuffer, fileName, contentType, optimize = false) => {
  let body = fileBuffer;
  let finalFileName = fileName;
  let finalContentType = contentType;

  if (optimize && contentType.startsWith('image/')) {
    try {
      body = await sharp(fileBuffer)
        .webp({ quality: 80 })
        .toBuffer();
      
      const extensionIndex = fileName.lastIndexOf('.');
      if (extensionIndex !== -1) {
        finalFileName = fileName.substring(0, extensionIndex) + '-optimized.webp';
      } else {
        finalFileName = fileName + '-optimized.webp';
      }
      finalContentType = 'image/webp';
    } catch (error) {
      console.error('Sharp optimization failed, falling back to original upload:', error);
      // Fallback to original buffer and filename if optimization fails
      body = fileBuffer;
      finalFileName = fileName;
      finalContentType = contentType;
    }
  }

  const fileStream = new Readable();
  fileStream.push(body);
  fileStream.push(null); // Indicate end of stream

  const pass = new PassThrough();
  const upload = new Upload({
    client: s3Client,
    params: {
      Bucket: process.env.AWS_BUCKET_NAME,
      Key: finalFileName,
      Body: pass,
      ContentType: finalContentType,
    },
  });

  fileStream.pipe(pass);

  try {
    const data = await upload.done();
    return data;
  } catch (error) {
    console.error('Error uploading file to S3:', error);
    throw error;
  }
};

module.exports = { uploadStreamToS3 };
