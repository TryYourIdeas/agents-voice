import {
    DeleteObjectCommand,
    GetObjectCommand,
    ListObjectsV2Command,
    PutObjectCommand,
    type S3Client,
} from "@aws-sdk/client-s3";
import { AlreadyExists, NotFound, PathConflict, VersionMismatch } from "./errors.ts";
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

    // Found by listing, not HeadObject: with ListBucket limited by prefix, S3 answers AccessDenied for a missing key.
    // The object itself sorts before every other key that starts with its name.
    const fileAt = async (fullKey: string) => {
        const page = await client.send(new ListObjectsV2Command({ Bucket, Prefix: fullKey, MaxKeys: 1 }));
        const first = page.Contents?.[0];
        return first?.Key === fullKey ? first : undefined;
    };
    const hasBelow = async (key: string) => {
        const page = await client.send(new ListObjectsV2Command({ Bucket, Prefix: directoryKey(key), MaxKeys: 1 }));
        return Boolean(page.KeyCount);
    };
    // S3 would accept both "a" and "a/b"; a disk does not, and the shadowed one cannot be reached.
    const refuseConflict = async (key: string) => {
        if (await hasBelow(key)) throw new PathConflict(`A directory has this name: ${key}`);
        const parts = key.split("/");
        for (let end = 1; end < parts.length; end++) {
            if (await fileAt(objectKey(parts.slice(0, end).join("/")))) throw new PathConflict(`A file is in the way of: ${key}`);
        }
    };

    return {
        async save(key, data, options = {}) {
            await refuseConflict(key);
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
                const absent = isMissing(error) || (nameOf(error) === "AccessDenied" && !(await fileAt(objectKey(key))));
                if (absent) throw new NotFound(`File does not exist: ${key}`);
                throw error;
            }
        },

        async stat(key) {
            if (key) {
                const file = await fileAt(objectKey(key));
                if (file) return { type: "file", size: file.Size ?? 0, version: file.ETag! };
                if (!(await hasBelow(key))) return undefined;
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
