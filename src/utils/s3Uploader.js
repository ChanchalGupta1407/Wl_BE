const { S3Client } = require('@aws-sdk/client-s3');
const { Upload } = require('@aws-sdk/lib-storage');
const { PassThrough, Readable } = require('stream');

const s3Client = new S3Client({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
  maxAttempts: 3, // Retry up to 3 times
  retryDelay: (attempt) => Math.pow(2, attempt) * 1000, // Exponential backoff
});

const uploadStreamToS3 = async (fileBuffer, fileName, contentType) => {
  const fileStream = new Readable();
  fileStream.push(fileBuffer);
  fileStream.push(null); // Indicate end of stream

  const pass = new PassThrough();
  const upload = new Upload({
    client: s3Client,
    params: {
      Bucket: process.env.AWS_BUCKET_NAME,
      Key: fileName,
      Body: pass,
      ContentType: contentType,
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
