const fs = require('fs');
const path = require('path');
const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const { loadEnv } = require('./env');

const CONTENT_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

function guessContentType(filePath) {
  return CONTENT_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function getS3Client(env) {
  const region = env.AWS_REGION;
  if (!region) {
    throw new Error('AWS_REGION not found in .env');
  }

  const hasExplicitCredentials = env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY;

  return new S3Client({
    region,
    credentials: hasExplicitCredentials
      ? {
          accessKeyId: env.AWS_ACCESS_KEY_ID,
          secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
        }
      : undefined,
  });
}

async function uploadFile(filePath, key) {
  const env = loadEnv(path.join(__dirname, '.env'));
  const bucket = env.AWS_S3_BUCKET;
  if (!bucket) {
    throw new Error('AWS_S3_BUCKET not found in .env');
  }

  const client = getS3Client(env);
  const directory = env.AWS_S3_BUCKET_DIRECTORY ? env.AWS_S3_BUCKET_DIRECTORY.replace(/^\/+|\/+$/g, '') : '';
  const baseKey = key || path.basename(filePath);
  const objectKey = directory ? `${directory}/${baseKey}` : baseKey;
  const body = fs.readFileSync(filePath);

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      Body: body,
      ContentType: guessContentType(filePath),
    })
  );

  return `https://${bucket}.s3.${env.AWS_REGION}.amazonaws.com/${objectKey}`;
}

module.exports = { uploadFile };
