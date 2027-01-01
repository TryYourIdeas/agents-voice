// Shared by the internal API routes that only one caller may use (outbox, job announcements).

import { timingSafeEqual } from "node:crypto";

export interface ApiResponse {
    status: number;
    headers?: Record<string, string>;
    /** Bytes are sent as they are; anything else as JSON. */
    body?: unknown;
}

export const apiError = (status: number, message: string): ApiResponse => ({ status, body: { error: message } });

export function sameToken(given: string | undefined, expected: string): boolean {
    const a = Buffer.from(given ?? "");
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
}
