/** Hands a file to the browser's download manager. */
export function downloadFile(filename: string, data: Uint8Array, type: string): void {
    const url = URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    // Revoking at once can cancel the download before the browser has read the blob.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
