// An in-memory stand-in for the five S3 commands the driver sends. Error names are those of Amazon S3.
export class FakeS3 {
    objects = new Map<string, { body: Uint8Array; etag: string }>();
    private revision = 0;

    /** `denyMissing`: an IAM policy that limits ListBucket by prefix makes Head/Get of a missing key AccessDenied. */
    constructor(private readonly pageSize = 1000, private readonly denyMissing = false) {}

    async send(command: { constructor: { name: string }; input: any }): Promise<any> {
        const input = command.input;
        const fail = (name: string) => Object.assign(new Error(name), { name });
        const found = this.objects.get(input.Key);
        switch (command.constructor.name) {
            case "PutObjectCommand": {
                if (input.IfNoneMatch === "*" && found) throw fail("PreconditionFailed");
                if (input.IfMatch !== undefined && !found) throw fail("NoSuchKey");
                if (input.IfMatch !== undefined && found!.etag !== input.IfMatch) throw fail("PreconditionFailed");
                const etag = `"${++this.revision}"`;
                this.objects.set(input.Key, { body: Buffer.from(input.Body), etag });
                return { ETag: etag };
            }
            case "GetObjectCommand": {
                if (!found) throw fail(this.denyMissing ? "AccessDenied" : "NoSuchKey");
                let body = found.body;
                if (input.Range) {
                    const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(input.Range)!;
                    if (Number(from) >= body.length) throw fail("InvalidRange");
                    body = body.subarray(Number(from), to ? Number(to) + 1 : body.length);
                }
                return { Body: { transformToByteArray: async () => body } };
            }
            case "HeadObjectCommand": {
                if (!found) throw fail(this.denyMissing ? "AccessDenied" : "NotFound");
                return { ContentLength: found.body.length, ETag: found.etag };
            }
            case "DeleteObjectCommand": {
                this.objects.delete(input.Key);
                return {};
            }
            case "ListObjectsV2Command": {
                const prefix: string = input.Prefix ?? "";
                const all = new Map<string, "object" | "prefix">();
                for (const key of [...this.objects.keys()].sort()) {
                    if (!key.startsWith(prefix)) continue;
                    const cut = input.Delimiter ? key.indexOf(input.Delimiter, prefix.length) : -1;
                    if (cut === -1) all.set(key, "object");
                    else all.set(key.slice(0, cut + 1), "prefix");
                }
                const start = Number(input.ContinuationToken ?? 0);
                const size = Math.min(input.MaxKeys ?? this.pageSize, this.pageSize);
                const page = [...all].slice(start, start + size);
                const truncated = start + size < all.size;
                return {
                    KeyCount: page.length,
                    Contents: page.filter(([, kind]) => kind === "object").map(([Key]) => ({ Key, Size: this.objects.get(Key)!.body.length, ETag: this.objects.get(Key)!.etag })),
                    CommonPrefixes: page.filter(([, kind]) => kind === "prefix").map(([Prefix]) => ({ Prefix })),
                    IsTruncated: truncated,
                    NextContinuationToken: truncated ? String(start + size) : undefined,
                };
            }
            default:
                throw new Error(`FakeS3: unsupported command ${command.constructor.name}`);
        }
    }
}
