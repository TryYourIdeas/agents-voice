import {
    DeleteObjectCommand,
    GetObjectCommand,
    HeadObjectCommand,
    ListObjectsV2Command,
    PutObjectCommand,
    type S3Client,
} from "@aws-sdk/client-s3";
import { AlreadyExists, NotFound, VersionMismatch } from "./errors.ts";
import type { Driver, Entry } from "./types.ts";

export interface S3DriverOptions {
    bucket: string;
    /** Prefix of every object key, without slashes at the ends. */
    prefix?: string;
    client: Pick<S3Client, "send">;
}

const nameOf = (error: unknown) => (error as Error).name;
const isMissing = (error: unknown) => nameOf(error) === "NoSuchKey" || nameOf(error) === "NotFound";
const isConditionFailure = (error: unknown) => nameOf(error) === "PreconditionFailed" || nameOf(error) === "ConditionalRequestConflict";

export function createS3Driver({ bucket: Bucket, prefix = "", client }: S3DriverOptions): Driver {
    const objectKey = (key: string) => [prefix, key].filter(Boolean).join("/");
    const directoryKey = (key: string) => {
        const full = objectKey(key);
        return full ? `${full}/` : "";
    };

    return {
        async save(key, data, options = {}) {
            try {
                const result = await client.send(
                    new PutObjectCommand({
                        Bucket,
                        Key: objectKey(key),
                        Body: typeof data === "string" ? Buffer.from(data) : data,
                        IfNoneMatch: options.ifAbsent ? "*" : undefined,
                        IfMatch: options.ifVersion,
                    }),
                );
                return { version: result.ETag! };
            } catch (error) {
                if (options.ifVersion !== undefined && (isMissing(error) || isConditionFailure(error))) {
                    throw new VersionMismatch(`File changed: ${key}`);
                }
                if (options.ifAbsent && isConditionFailure(error)) throw new AlreadyExists(`File already exists: ${key}`);
                throw error;
            }
        },

        async load(key, { offset = 0, length } = {}) {
            if (length === 0) return new Uint8Array();
            const end = length === undefined ? "" : offset + length - 1;
            try {
                const result = await client.send(
                    new GetObjectCommand({
                        Bucket,
                        Key: objectKey(key),
                        Range: offset === 0 && length === undefined ? undefined : `bytes=${offset}-${end}`,
                    }),
                );
                return await result.Body!.transformToByteArray();
            } catch (error) {
                if (nameOf(error) === "InvalidRange") return new Uint8Array();
                if (isMissing(error)) throw new NotFound(`File does not exist: ${key}`);
                throw error;
            }
        },

        async stat(key) {
            if (key) {
                try {
                    const head = await client.send(new HeadObjectCommand({ Bucket, Key: objectKey(key) }));
                    return { type: "file", size: head.ContentLength ?? 0, version: head.ETag! };
                } catch (error) {
                    if (!isMissing(error)) throw error;
                }
                const below = await client.send(new ListObjectsV2Command({ Bucket, Prefix: directoryKey(key), MaxKeys: 1 }));
                if (!below.KeyCount) return undefined;
            }
            return { type: "directory", size: 0, version: "" };
        },

        async ls(key) {
            const Prefix = directoryKey(key);
            const entries: Entry[] = [];
            let ContinuationToken: string | undefined;
            do {
                const page = await client.send(new ListObjectsV2Command({ Bucket, Prefix, Delimiter: "/", ContinuationToken }));
                for (const { Key } of page.Contents ?? []) {
                    const name = Key!.slice(Prefix.length);
                    if (name) entries.push({ name, type: "file" });
                }
                for (const common of page.CommonPrefixes ?? []) {
                    entries.push({ name: common.Prefix!.slice(Prefix.length, -1), type: "directory" });
                }
                ContinuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
            } while (ContinuationToken);
            return entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
        },

        async makeDirectory() {},

        async remove(key) {
            await client.send(new DeleteObjectCommand({ Bucket, Key: objectKey(key) }));
        },
    };
}
