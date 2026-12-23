# storage

Saves and reads files through one interface. The path selects the place: `/local/...` or `/s3/...`. A relative path
is local.

```ts
const storage = storageFromEnv(process.env, ".");
await storage.save("/s3/reports/summary.md", text);
await storage.ls("/s3/reports");
```

A write never gives a file and a directory the same name (`PathConflict`).

`scope("devices/a")` gives a view that cannot reach files outside `devices/a` in any mount.

Build with `npm run build`. A package that uses it through `file:` gets a copy: install it again after a build.
