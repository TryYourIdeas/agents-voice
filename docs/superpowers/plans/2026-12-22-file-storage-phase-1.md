# File Storage Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `lib/storage` (local disk and Amazon S3 behind `/local` and `/s3`) and let the agent's file tools use it.

**Architecture:** A framework-free TypeScript package holds one `Storage` interface, one driver per mount, and path and scope rules. The bot gets one adapter, `whatsap/lib/device-storage.ts`, that turns a tool path into a device-scoped storage path. The file tools call that adapter.

**Tech Stack:** TypeScript (ESM, Node 26), `@aws-sdk/client-s3` `^3.1127.0`, vitest `^5.0.0`.

**Spec:** `docs/superpowers/specs/2026-12-22-file-storage-design.md` (Phase 1 only).

## Global Constraints

- Variables: `STORAGE_S3_BUCKET`, `STORAGE_S3_REGION`, `STORAGE_S3_PREFIX`, `STORAGE_S3_ACCESS_KEY_ID`, `STORAGE_S3_SECRET_ACCESS_KEY`, `STORAGE_S3_ENDPOINT`. All in `.env` files.
- Without `STORAGE_S3_BUCKET`, `/s3` gives `NotConfigured`, and local behaviour does not change. Never write to local disk as a replacement for S3.
- Device keys in S3: `<prefix>/devices/<name>/...`.
- `lib/storage` imports no LangChain or WhatsApp code. It is built to `dist` (Node cannot strip types under `node_modules`).
- Never edit or commit `.env.whatsap-llama` or `whatsap/.env`.
- The working tree already has uncommitted changes that are not part of this work, also in `docs/user-guides/config.md`. Before the first commit, ask the user how to handle them. Commit only the files of the task.
- Commit messages: `feat: <description>`, `refactor: ...`, `docs: ...`, `config: ...`, and end with the attribution line of the session.
- Documentation text is ASD-STE100.

## Review Focus

1. `/s3/...` when S3 is not configured: a clear error, and no local file (Task 3).
2. `..` in an `/s3` or `/local` path that goes to a different device: rejected (Tasks 1 and 3).
3. A path such as `s3/report.md` (no first slash) is a local file; the tool reply must say where the file went (Task 3).
4. A directory with more than 1000 S3 objects: `ls` shows all of them (Task 2).
5. Names with spaces and non-ASCII letters, and binary content, come back unchanged from both drivers (Tasks 1 and 2).

---

### Task 1: `lib/storage` with the local driver

**Files:**
- Create: `lib/storage/{package.json,tsconfig.json,tsconfig.build.json,vitest.config.ts,README.md}`
- Create: `lib/storage/src/{index.ts,types.ts,errors.ts,storage.ts,local-driver.ts}`
- Test: `lib/storage/src/storage.contract.ts` (shared behaviour set), `lib/storage/src/local.test.ts`

Copy the two tsconfig files and the vitest config from `lib/langchain-agent-kit`. `package.json`: name `storage`, same `exports`, `types` and scripts. In `tsconfig.build.json`, also exclude `src/**/*.contract.ts` and `src/fake-s3.ts`.

**Interfaces — Produces:**

```ts
export type EntryType = "file" | "directory";
export interface Stat { type: EntryType; size: number; version: string }
export interface Entry { name: string; type: EntryType }
export interface SaveOptions { ifAbsent?: boolean; ifVersion?: string }
export interface LoadOptions { offset?: number; length?: number }
export interface Storage {
  save(path: string, data: string | Uint8Array, options?: SaveOptions): Promise<{ version: string }>;
  load(path: string, options?: LoadOptions): Promise<Uint8Array>;
  stat(path: string): Promise<Stat | undefined>;
  ls(path: string): Promise<Entry[]>;            // one level, sorted by name; missing directory = []
  makeDirectory(path: string): Promise<void>;    // S3: does nothing
  remove(path: string): Promise<void>;           // one file; missing file = no error
  scope(subPath: string): Storage;
}
// A driver is a Storage without `scope`; it gets normalised keys ("" = mount root).
export type Driver = Omit<Storage, "scope">;
export function createStorage(mounts: { local: Driver; s3?: Driver }): Storage;
export function createLocalDriver(rootDir: string): Driver;
// errors.ts: all extend StorageError; `name` equals the class name
export class NotFound, AlreadyExists, VersionMismatch, OutsideScope, NotConfigured
```

Path rules (in `storage.ts`): `/local[/...]` and `/s3[/...]` select the mount; a relative path is local; any other absolute path throws `OutsideScope`; normalise with `path.posix.normalize`; a result that starts with `..` throws `OutsideScope`. Scope prefixes are added after this check, so `..` cannot leave a scope. A missing `s3` driver throws `NotConfigured` with the text `S3 storage is not configured (set STORAGE_S3_BUCKET).`

- [ ] **Step 1: Write the failing tests.** `storage.contract.ts` exports `contract(label: string, make: () => Promise<Storage>, mount: "/local" | "/s3")`:

```ts
it("saves and loads text and bytes", ...)          // load(`${mount}/a/b.txt`) equals "hi"; Uint8Array [0,255,10] round trip
it("keeps spaces and non-ASCII names", ...)        // `${mount}/relatório final.md` round trip, and ls shows the name
it("loads a byte range", ...)                      // "0123456789": {offset:3,length:4} -> "3456"; {offset:50} -> ""
it("lists one level, sorted", ...)                 // a.txt, sub/b.txt -> [{name:"a.txt",type:"file"},{name:"sub",type:"directory"}]
it("lists a missing directory as empty", ...)      // []
it("stats file, directory and missing", ...)       // size 2; type "directory"; undefined
it("throws NotFound on load of a missing file", ...)
it("ifAbsent refuses to overwrite", ...)           // rejects AlreadyExists, content unchanged
it("ifVersion refuses a stale write", ...)         // save, save, then save with first version rejects VersionMismatch; also for a missing file
it("removes, and ignores a missing file", ...)
it("cannot leave a scope", ...)                    // scope("devices/a").load(`${mount}/../b/x`) rejects OutsideScope
```

`local.test.ts` runs the contract on a `mkdtemp` directory and adds:

```ts
it("treats a relative path as local")
it("rejects an absolute path under no mount", ...)     // load("/etc/passwd") -> OutsideScope
it("gives NotConfigured for /s3 without an s3 driver") // and the temp directory stays empty
```

- [ ] **Step 2:** `cd lib/storage && pnpm install && pnpm test` — Expected: FAIL (modules not found).
- [ ] **Step 3: Implement.** Local driver: `ifAbsent` uses flag `wx`; `version` is `` `${mtimeMs}-${size}` ``; `save` makes parent directories; `load` with a range reads with a file handle and does not read the whole file.
- [ ] **Step 4:** `pnpm test && pnpm build` — Expected: PASS, `dist/index.js` exists.
- [ ] **Step 5:** Commit `feat: add storage package with local driver`.

### Task 2: S3 driver and configuration

**Files:**
- Create: `lib/storage/src/{s3-driver.ts,config.ts}`
- Test: `lib/storage/src/{fake-s3.ts,s3.test.ts,config.test.ts}`
- Modify: `lib/storage/package.json` (dependency `@aws-sdk/client-s3`), `lib/storage/src/index.ts`

**Interfaces:**
- Consumes: `Driver`, errors, `contract` (Task 1).
- Produces:

```ts
export function createS3Driver(options: { bucket: string; prefix?: string; client: Pick<S3Client, "send"> }): Driver;
export interface S3Config { bucket: string; prefix: string; region?: string; endpoint?: string; credentials?: { accessKeyId: string; secretAccessKey: string } }
export function s3ConfigFromEnv(env: NodeJS.ProcessEnv): S3Config | undefined;   // undefined without STORAGE_S3_BUCKET
export function storageFromEnv(env: NodeJS.ProcessEnv, localRoot: string): Storage; // reuses one S3Client per process
```

S3 behaviour: `load` range uses `Range: bytes=a-b` (`InvalidRange` = empty result, `length: 0` sends no request); `ifAbsent` uses `IfNoneMatch: "*"`; `ifVersion` uses `IfMatch`; `version` is the ETag; `PreconditionFailed` or `ConditionalRequestConflict` become `AlreadyExists` or `VersionMismatch`; `IfMatch` on a missing key (`NoSuchKey`) becomes `VersionMismatch`; `ls` uses `ListObjectsV2` with `Delimiter: "/"` and follows `ContinuationToken`; `stat` uses `HeadObject`, then a one-key list for a directory; the mount root is always a directory. Do not report the directory marker key (empty name). Set `forcePathStyle` when an endpoint is set.

- [ ] **Step 1: Write the failing tests.** `fake-s3.ts` is an in-memory `send` for `GetObject`, `PutObject`, `HeadObject`, `ListObjectsV2` and `DeleteObject`, with page size 1000 and the error names above. `s3.test.ts`:

```ts
contract("s3 (fake)", async () => createStorage({ local, s3: createS3Driver({ bucket: "b", prefix: "p", client: new FakeS3() }) }), "/s3");
it("lists all entries across result pages")   // 1500 files -> ls length 1500
it("puts keys below the prefix and scope")    // scope("devices/a").save("/s3/x.md") -> key "p/devices/a/x.md"
it("passes other errors through")             // AccessDenied from send is not turned into NotFound
// optional, real bucket:
describe.skipIf(!process.env.STORAGE_TEST_BUCKET)("s3 (real)", ...)  // contract with prefix `storage-test/<random>`
```

`config.test.ts`: no bucket gives `undefined`; only one of the two key variables gives no `credentials`; prefix slashes are trimmed.

- [ ] **Step 2:** `pnpm test` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** `pnpm test && pnpm build` — Expected: PASS (real-bucket set skipped).
- [ ] **Step 5:** Commit `feat: add S3 driver to storage`.

### Task 3: Device storage, write and read tools

**Files:**
- Create: `whatsap/lib/device-storage.ts`, `whatsap/lib/device-storage.test.ts`, `whatsap/tools/file-tools.storage.test.ts`
- Modify: `whatsap/package.json` (`"storage": "file:../lib/storage"`), `whatsap/pnpm-lock.yaml`, `whatsap/Dockerfile` (copy, install and build `lib/storage` as for `langchain-agent-kit`), `whatsap/tools/{write-file,read-file}.tool.ts`, `whatsap/lib/read-file-slice.ts` and its test

`pnpm` copies a `file:` dependency. After a change in `lib/storage`, build it and run `pnpm install` in `whatsap/` again.

**Interfaces:**
- Consumes: `storageFromEnv`, `Storage` (Tasks 1-2), `resolveDeviceDir` (exists).
- Produces:

```ts
export function deviceStorage(config: any, inputPath: string): { storage: Storage; path: string; onS3: boolean };
export function readFileSlice(storage: Storage, path: string, offset?: number, maxBytes?: number): Promise<string>;
```

`deviceStorage`: scope is `resolveDeviceDir(config)` on `storageFromEnv(process.env, ".")`. `/s3` or `/s3/...` stays an S3 path. `/local/...` loses the mount. Any other input keeps the current rules: a first `/` is ignored, and a `devices/<name>/` prefix of this device is removed. An `OutsideScope` error message contains `escapes the device's own directory`.

- [ ] **Step 1: Write the failing tests.** `device-storage.test.ts` (thread id `device:zz-storage-test:chat`):

```ts
it.each(["notes/a.md", "/notes/a.md", "/local/notes/a.md", "devices/zz-storage-test/notes/a.md"])("maps %s to the local notes/a.md")
it("maps /s3/a.md to S3")                              // onS3 true
it("rejects a path to a different device")             // "../other/x", "/s3/../other/x", "/local/../other/x"
it("needs a device context")                           // /no device context/
```

`file-tools.storage.test.ts`:

```ts
it("writes and reads a local file")                    // reply: "Successfully wrote to file: a.md"
it("fails for /s3 when S3 is not configured")          // rejects /not configured/; no devices/zz-storage-test/s3 directory
it("says that an S3 write went to S3")                 // inject a fake driver (vi.mock of "storage"'s storageFromEnv); reply ends " (Amazon S3)"
it("says that s3/x.md is a local file")                // reply: "Successfully wrote to file: s3/x.md (local disk; use /s3/... for Amazon S3)"
it("gives a clear error for a missing file")           // /does not exist/
```

The last reply text applies only to a relative path that starts with `s3/`. In `read-file-slice.test.ts`, keep every case and call it with `createStorage({ local: createLocalDriver(dir) })` and a relative name.

- [ ] **Step 2:** `cd whatsap && pnpm install && pnpm test device-storage file-tools read-file-slice` — Expected: FAIL.
- [ ] **Step 3: Implement.** `read-file-slice` uses `stat` for the size and `load` for the range. PDFs use `load` then `pdfToText`. Add to the `my_write_file` and `my_read_file` descriptions: `Paths that start with /s3/ are stored in Amazon S3 and persist there; execute_bash cannot see them. All other paths are on local disk.`
- [ ] **Step 4:** `pnpm test` — Expected: PASS.
- [ ] **Step 5:** Commit `feat: let the file read and write tools use storage`.

### Task 4: List, directory and download tools

**Files:**
- Modify: `whatsap/tools/{list-directory.tools,create-directory.tool,check-directory-exists.tool,downloadFile.tool}.ts`, `whatsap/tools/create-directory.tool.test.ts`
- Test: `whatsap/tools/file-tools.storage.test.ts`

`check_directory_exists` is not in the spec list. Include it: without this change it answers from local disk for an `/s3` path.

**Interfaces — Consumes:** `deviceStorage` (Task 3).

- [ ] **Step 1: Write the failing tests.** Add:

```ts
it("lists names, sorted")                              // ["a.md","sub"]
it("keeps the errors for a missing directory and for a file")  // /Directory does not exist/, /Path is not a directory/
it("lists the device root when it does not exist on S3")       // "/s3" -> []
it("create_directory on /s3 succeeds and writes nothing")
it("check_directory_exists answers for /s3")           // true after a write below it, else "(does not exist)"
it("download_file saves bytes to /s3")                 // stub fetch; reply ends " (Amazon S3)"
```

Rewrite `create-directory.tool.test.ts` to check real directories below `devices/zz-storage-test` in place of the `fs.mkdir` mock: the storage package is outside the mock. Keep its five cases.

- [ ] **Step 2:** `pnpm test file-tools create-directory` — Expected: FAIL.
- [ ] **Step 3: Implement** with `stat`, `ls`, `makeDirectory` and `save`. Add the `/s3` sentence from Task 3 to each description.
- [ ] **Step 4:** `pnpm test` — Expected: PASS.
- [ ] **Step 5:** Commit `feat: let the directory and download tools use storage`.

### Task 5: Shell credentials, configuration, documents

**Files:**
- Modify: `whatsap/tools/execute-bash.tool.ts` and its test, `whatsap/env.example`, `docs/user-guides/{config,features,manual}.md`, `docs/domain/{README,glossary,context-map,model}.md`, the spec, `whatsap/CLAUDE.md`, `CLAUDE.md` (name `lib/storage` under Architecture)

- [ ] **Step 1: Write the failing test.**

```ts
it("does not give storage or AWS credentials to the shell")
// process.env.STORAGE_S3_SECRET_ACCESS_KEY = "s1"; AWS_SECRET_ACCESS_KEY = "s2"; output of `env` contains neither, and contains "PATH="
```

- [ ] **Step 2:** `pnpm test execute-bash` — Expected: FAIL.
- [ ] **Step 3:** Pass `env` to `exec`: a copy of `process.env` without keys that start with `STORAGE_S3_` or `AWS_`.
- [ ] **Step 4:** `pnpm test` — Expected: PASS.
- [ ] **Step 5: Documents.** Add the six variables to `env.example` (empty values). In `config.md`: the variables, a private bucket with public access blocked, an IAM policy limited to the bucket and prefix (`s3:GetObject`, `PutObject`, `DeleteObject`, `ListBucket`), and that the variables go in `.env.whatsap-llama` for the Docker stack. State the `execute_bash` limit. In `docs/domain/`, remove `PLANNED` from what Phase 1 built (Storage, Mount, Storage path, Storage scope, file tools); Run lock, Practice Library and knowledge notes stay `PLANNED`. In the spec, set the status to approved and add `makeDirectory` to the interface.
- [ ] **Step 6: Verify the image.** `docker compose -f whatsap-llama-cpp-stt-tts-vision.yml build whatsap` then `docker compose -f whatsap-llama-cpp-stt-tts-vision.yml run --rm --no-deps --entrypoint node whatsap -e "import('storage').then(m=>console.log(typeof m.storageFromEnv))"` — Expected: `function`.
- [ ] **Step 7:** Commit `feat: protect storage credentials and document storage`.

After Task 5, a real-bucket check needs a bucket from the user: `STORAGE_TEST_BUCKET=<name> pnpm test` in `lib/storage`. Until it runs, report that S3 was tested only with the fake client.
