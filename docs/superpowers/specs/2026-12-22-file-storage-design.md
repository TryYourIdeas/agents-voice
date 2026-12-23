# File storage: local disk and Amazon S3

Date: 2026-12-22. Status: approved. Phase 1 is built.

Items marked **(proposed)** were not discussed. The writer selected them. Examine these items first.

## Intent

Some files must persist in Amazon S3. Code must save and read files through one component. The path tells the
component where the file is:

```ts
await storage.save("/s3/reports/summary.md", text);
await storage.load("/local/notes/todo.md");
await storage.ls("/s3/reports");
```

The component starts small and gets more methods when a caller needs them.

## Goals

- One interface for local files and S3.
- The agent's file tools can use `/s3`.
- Saved stories, saved pitches and knowledge notes can persist in S3.
- The complete `generate-posts` process can be in S3: queue, work in progress and results.

## Non-goals

- `execute_bash` does not see S3 files.
- The WhatsApp session, SQLite logs, device definitions, scheduled tasks and agent memory stay on local disk.
- No mounted S3 file system.
- No synchronisation between local disk and S3.

## Anti-goals

- A device reads or writes the files of a different device through the file tools.
- Private files go into the bucket that serves public images.
- A prompt runs two times and publishes two draft articles.
- A system without S3 configuration stops working.

## Approaches

| | Approach | Trade-off |
|---|---|---|
| A | `unstorage` with a thin layer | Drivers exist. It is a key-value store, and its S3 driver documents only static keys. |
| **B** | **Our interface, `node:fs` driver and AWS SDK driver** | **More code to write and test. We define the behaviour. Selected.** |
| C | Mount the bucket as a folder | The shell sees the files. It needs container privileges and does not behave as a disk. |

## Domain model

File storage is a **generic** subdomain. It gets an adapter and no aggregates.

- New terms: **Storage**, **Mount**, **Storage path**, **Storage scope**, **Run lock**.
- Affected contexts: Conversation tools (file tools), Practice Library, Browser Channel (knowledge notes), and the
  external `generate-posts` pipeline.
- Changed invariant: Practice Library files can be in S3. All its other rules stay.
- New invariant: one `generate-posts` pipeline runs at most one time for each prompt queue.

## The component

A new TypeScript package, `lib/storage`, built to `dist` as `lib/langchain-agent-kit` is. **(proposed)**

```ts
interface Storage {
  save(path: string, data: string | Uint8Array, options?: { ifAbsent?: boolean; ifVersion?: string }): Promise<{ version: string }>;
  load(path: string, options?: { offset?: number; length?: number }): Promise<Uint8Array>;
  stat(path: string): Promise<{ type: "file" | "directory"; size: number; version: string } | undefined>;
  ls(path: string): Promise<{ name: string; type: "file" | "directory" }[]>;
  makeDirectory(path: string): Promise<void>; // S3: does nothing
  remove(path: string): Promise<void>;
  scope(subPath: string): Storage;
}
```

Rules:

- `/local/...` and `/s3/...` select a mount. A relative path means `/local`. A different absolute path is an error.
  The file tools keep their current rule: they read `/x` as `x`, unless `x` starts with `s3/` or `local/`.
- A path that contains `..` and goes above its mount or scope is an error.
- `scope("devices/<name>")` adds the same prefix to each mount. Callers cannot go above it.
- `ls` gives one level, sorted. It reads all S3 result pages. A missing directory gives an empty list.
- S3 has no directories. A directory exists when a file is below it.
- `ifAbsent` fails if the file exists. `ifVersion` fails if the file changed. S3 uses conditional writes. The local
  driver uses an exclusive create, and it compares the modification time and size. The local comparison is not
  atomic between processes.
- Errors are the same for the two drivers: `NotFound`, `AlreadyExists`, `VersionMismatch`, `OutsideScope`,
  `NotConfigured`, `PathConflict`.
- A write never gives a file and a directory the same name. A path that names a directory is `PathConflict`.

There is no `move`. A caller that must move a file saves it and then removes the source.

## Configuration

All values are in `.env` files. **(proposed)**

| Variable | Use |
|---|---|
| `STORAGE_S3_BUCKET` | Private bucket. If empty, `/s3` gives `NotConfigured`. |
| `STORAGE_S3_REGION` | Region. |
| `STORAGE_S3_PREFIX` | Optional prefix for all keys. |
| `STORAGE_S3_ACCESS_KEY_ID`, `STORAGE_S3_SECRET_ACCESS_KEY` | Optional. Without them, the AWS default sign-in chain applies. |
| `STORAGE_S3_ENDPOINT` | Optional. For a test server. |
| `PRACTICE_STORAGE_ROOT`, `KNOWLEDGE_STORAGE_ROOT`, `GENERATE_POSTS_STORAGE_ROOT` | `/local` (default) or `/s3`. |

The bucket must block public access. The IAM policy must permit only this bucket and prefix.

## Phases

Each phase works and can ship by itself. Each phase gets its own implementation plan.

### Phase 1: component and agent files

- Make `lib/storage`.
- `my_write_file`, `my_read_file`, `list_directory`, `create_directory`, `check_directory_exists` and `download_file` use it with the device
  scope. S3 keys are `<prefix>/devices/<name>/...`.
- `create_directory` on `/s3` does nothing and reports success.
- `render_diagram` and `web_search` continue to write local files. The bot sends diagrams from a local path.
  **(proposed)**
- Tool descriptions tell the model about `/s3`, and that `execute_bash` does not see it.

### Phase 2: app data

- The Practice Library uses the storage root `PRACTICE_STORAGE_ROOT`. Its functions become asynchronous.
- The knowledge notes use `KNOWLEDGE_STORAGE_ROOT`. The server does index updates one at a time and writes with
  `ifVersion`.
- A copy command puts existing files in S3. It does not delete the local files. **(proposed)**

### Phase 3: `generate-posts`

Layout below the root: `generate-posts/prompts-{post,tip,video,animation}/{pending,in-progress,done,output}/`.

- The four scripts contain the same queue code. Move it into one module that uses storage. **(proposed)**
- **Run lock.** Before a run, the script creates `<queue>/lock.json` with `ifAbsent`. It contains a run id and a
  time. The script writes the time again each minute with `ifVersion`. A different runner can take a lock that is
  older than 10 minutes, also with `ifVersion`. If a runner loses its lock, it stops before it publishes.
  **(proposed)**
- A script works on local temporary files, because `ffmpeg` and Chromium need them. It saves each output file to
  storage after it writes the file. It removes the temporary files after the run.
- A failed run leaves the prompt in `in-progress`. The next run processes it again, as now.
- **No second publish.** After a script publishes a draft article, it saves `output/<run>/published.json`. A run
  that finds this file does not publish again. This applies when a run stops after the publish step. **(proposed)**
- The UI server reads queues and results through storage. `startRun` saves the prompt with `ifAbsent`. The `/api/v1`
  request and response shapes do not change.
- `generate-posts` depends on `file:../whatsap-agent/lib/storage`. Its Docker build gets the package as an
  additional build context. This connects the two repositories: they must stay side by side. **(proposed)**
- Remove the bot tools `post_queue_prompt` and `post_run_pipeline` and `lib/generate-posts.ts` (keep `slugify`).
  They write to a local folder, and `post_generate` replaces them. **(proposed)**
- A copy command puts the existing `prompts-*` folders in S3. It does not delete them.

A different computer can add prompts and read results, if it uses the same bucket. Step progress stays in the
memory of the UI server that started the run.

## Errors

- If S3 is not available, the operation fails with a message. Storage does not write to local disk as a
  replacement.
- If a `generate-posts` upload fails, the run fails and keeps its temporary files. The log gives their location.

## Security

- `execute_bash` runs in the bot process environment and can read the S3 credentials. Remove the `STORAGE_S3_*` and
  `AWS_*` variables from its environment. **(proposed)** This is not a full barrier. The device scope applies to the
  file tools only, as device directories do now.

## Tests

- One behaviour test set runs against the two drivers. The S3 driver uses a fake S3 client.
- An optional test runs the same set against a real bucket.
- Tests for scope escape, result pages, conditional writes, byte ranges, and two runners that want one run lock.

## Documentation

Update `docs/user-guides/config.md`, `features.md`, `manual.md`, the `generate-posts` guides and `docs/domain/`.

## Decisions for the builder

File layout in `lib/storage`, the error class design, and the names of the copy commands.
