import { readFileSync } from 'fs';
import { basename, extname, join } from 'path';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { loadEnv } from './env.js';

const CONTENT_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

function guessContentType(filePath: string): string {
  return CONTENT_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function getS3Client(env: Record<string, string>): S3Client {
  const region = env.AWS_REGION;
  if (!region) {
    throw new Error('AWS_REGION not found in .env');
  }

  const hasExplicitCredentials = env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY;

  return new S3Client({
    region,
    // Falls back to the default credential provider chain (env vars,
    // ~/.aws/credentials, IAM role) when explicit keys aren't in .env.
    credentials: hasExplicitCredentials
      ? {
          accessKeyId: env.AWS_ACCESS_KEY_ID,
          secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
        }
      : undefined,
  });
}

async function uploadImage(filePath: string, key?: string): Promise<string> {
  const env = loadEnv(join(import.meta.dirname, '.env'));
  const bucket = env.AWS_S3_BUCKET;
  if (!bucket) {
    throw new Error('AWS_S3_BUCKET not found in .env');
  }

  const client = getS3Client(env);
  const directory = env.AWS_S3_BUCKET_DIRECTORY ? env.AWS_S3_BUCKET_DIRECTORY.replace(/^\/+|\/+$/g, '') : '';
  const baseKey = key || basename(filePath);
  const objectKey = directory ? `${directory}/${baseKey}` : baseKey;
  const body = readFileSync(filePath);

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

async function main() {
  const filePath = process.argv[2];
  const key = process.argv[3];

  if (!filePath) {
    console.error('Usage: npx tsx s3-upload.ts <path-to-image> [s3-key]');
    process.exit(1);
  }

  const url = await uploadImage(filePath, key);
  console.log(`Uploaded to: ${url}`);
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
