// Reads the STORAGE_S3_* variables and builds the storage an application uses.
import { S3Client } from "@aws-sdk/client-s3";
import { createLocalDriver } from "./local-driver.ts";
import { createS3Driver } from "./s3-driver.ts";
import { createStorage } from "./storage.ts";
import type { Storage } from "./types.ts";

export interface S3Config {
    bucket: string;
    prefix: string;
    region?: string;
    endpoint?: string;
    /** Without them the AWS default sign-in chain applies. */
    credentials?: { accessKeyId: string; secretAccessKey: string };
}

/** Undefined without STORAGE_S3_BUCKET: then /s3 is not configured. */
export function s3ConfigFromEnv(env: NodeJS.ProcessEnv): S3Config | undefined {
    const bucket = env.STORAGE_S3_BUCKET;
    if (!bucket) return undefined;
    const accessKeyId = env.STORAGE_S3_ACCESS_KEY_ID;
    const secretAccessKey = env.STORAGE_S3_SECRET_ACCESS_KEY;
    return {
        bucket,
        prefix: (env.STORAGE_S3_PREFIX ?? "").replace(/^\/+|\/+$/g, ""),
        region: env.STORAGE_S3_REGION || undefined,
        endpoint: env.STORAGE_S3_ENDPOINT || undefined,
        credentials: accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : undefined,
    };
}

const clients = new Map<string, S3Client>();

function clientFor({ region, endpoint, credentials }: S3Config): S3Client {
    const id = JSON.stringify([region, endpoint, credentials]);
    let client = clients.get(id);
    if (!client) {
        client = new S3Client({ region, endpoint, credentials, forcePathStyle: endpoint !== undefined });
        clients.set(id, client);
    }
    return client;
}

export function storageFromEnv(env: NodeJS.ProcessEnv, localRoot: string): Storage {
    const s3 = s3ConfigFromEnv(env);
    return createStorage({
        local: createLocalDriver(localRoot),
        s3: s3 && createS3Driver({ bucket: s3.bucket, prefix: s3.prefix, client: clientFor(s3) }),
    });
}
