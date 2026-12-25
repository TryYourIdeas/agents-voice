// The parts of the File System Access API that TypeScript's DOM library does not declare.
interface FileSystemHandle {
    queryPermission(descriptor?: { mode: "readwrite" }): Promise<PermissionState>;
    requestPermission(descriptor?: { mode: "readwrite" }): Promise<PermissionState>;
}

declare function showDirectoryPicker(options?: { mode: "readwrite" }): Promise<FileSystemDirectoryHandle>;
