export function debugLog(enabled: boolean, tag: string, message: string): void {
  if (enabled) console.log(`  [debug:${tag}] ${message}`);
}
