export class StorageError extends Error {
    constructor(message: string) {
        super(message);
        this.name = new.target.name;
    }
}

export class NotFound extends StorageError {}
export class AlreadyExists extends StorageError {}
export class VersionMismatch extends StorageError {}
export class OutsideScope extends StorageError {}
export class NotConfigured extends StorageError {}
/** A write would give a file and a directory the same name. */
export class PathConflict extends StorageError {}
