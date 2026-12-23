export type EntryType = "file" | "directory";

export interface Stat {
    type: EntryType;
    size: number;
    /** Changes when the file changes. Pass it as `ifVersion`. */
    version: string;
}

export interface Entry {
    name: string;
    type: EntryType;
}

export interface SaveOptions {
    /** Fail with AlreadyExists if the file exists. */
    ifAbsent?: boolean;
    /** Fail with VersionMismatch if the file is not at this version. */
    ifVersion?: string;
}

export interface LoadOptions {
    offset?: number;
    length?: number;
}

export interface Storage {
    save(path: string, data: string | Uint8Array, options?: SaveOptions): Promise<{ version: string }>;
    load(path: string, options?: LoadOptions): Promise<Uint8Array>;
    stat(path: string): Promise<Stat | undefined>;
    /** One level, sorted by name. A missing directory is empty. */
    ls(path: string): Promise<Entry[]>;
    /** S3 has no directories, so there it does nothing. */
    makeDirectory(path: string): Promise<void>;
    /** Removes one file. A missing file is not an error. */
    remove(path: string): Promise<void>;
    /** A view limited to `subPath` in every mount. */
    scope(subPath: string): Storage;
}

/** One mount. It gets normalised keys relative to its root; "" is the root. */
export type Driver = Omit<Storage, "scope">;
