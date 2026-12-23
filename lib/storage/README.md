# @jlabrada/storage

Saves and reads files through one interface. The path selects the place: `/local/...` or `/s3/...`. A relative path
is local.

```ts
const storage = storageFromEnv(process.env, ".");
await storage.save("/s3/reports/summary.md", text);
await storage.ls("/s3/reports");
```

A write never gives a file and a directory the same name (`PathConflict`).

`scope("devices/a")` gives a view that cannot reach files outside `devices/a` in any mount.

## Install

```sh
npm install @jlabrada/storage
```

## Settings

`storageFromEnv(env, localRoot)` reads `STORAGE_S3_BUCKET`, `STORAGE_S3_REGION`, `STORAGE_S3_PREFIX`,
`STORAGE_S3_ACCESS_KEY_ID`, `STORAGE_S3_SECRET_ACCESS_KEY` and `STORAGE_S3_ENDPOINT`. Without a bucket, `/s3` is
not configured. Without the two key variables, the AWS default sign-in chain applies.

## Publish a new version

1. Change `version` in `package.json`.
2. Run `npm publish` in this folder. It builds and tests first.
3. Change the version in each project that uses the package, and run its install command.
