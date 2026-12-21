// lib/pending-post.ts
//
// Human-in-the-loop gate for starting a post from the Chrome side panel. The agent can only *propose* a post here
// (tools/post-propose.tool.ts); the pipeline starts when the human confirms the proposal in the panel
// (browser-api.ts). The proposal id is made here and never shown to the model, and the match is made in code, so
// text on a web page (prompt injection) cannot start a run. In memory only: a proposal is lost on restart, which
// fails safe (nothing runs). Same shape as lib/pending-mail.ts.

import { randomUUID } from "node:crypto";

export const PENDING_POST_TTL_MS = 15 * 60_000;

export interface PostProposal {
    id: string;
    /** Folder name of the run, as the pipeline will slug it. */
    name: string;
    /** The raw prompt the user is shown and confirms. */
    prompt: string;
    /** A narrated animation instead of an image; never published. */
    animated: boolean;
    /** Publish the result as a draft article; always false for an animation. */
    publish: boolean;
    createdAt: number;
}

export type PostProposalInput = Pick<PostProposal, "name" | "prompt"> & { animated?: boolean; publish?: boolean };

const pending = new Map<string, PostProposal>();

export const pendingPostKey = (device: string, chatId: string) => `${device}:${chatId}`;

/** One proposal per chat: a new proposal replaces the previous one. */
export function setPendingPost(key: string, input: PostProposalInput, now = Date.now()): PostProposal {
    const animated = input.animated === true;
    const proposal: PostProposal = {
        id: randomUUID(),
        name: input.name,
        prompt: input.prompt,
        animated,
        publish: !animated && input.publish !== false,
        createdAt: now,
    };
    pending.set(key, proposal);
    return proposal;
}

export function getPendingPost(key: string, now = Date.now()): PostProposal | undefined {
    const p = pending.get(key);
    if (!p) return undefined;
    if (now - p.createdAt > PENDING_POST_TTL_MS) {
        pending.delete(key);
        return undefined;
    }
    return p;
}

/** Removes and returns the proposal only if `id` is the pending one; anything else leaves it alone. */
export function takePendingPost(key: string, id: string, now = Date.now()): PostProposal | undefined {
    const p = getPendingPost(key, now);
    if (!p || p.id !== id) return undefined;
    pending.delete(key);
    return p;
}

export function resetPendingPost(): void {
    pending.clear();
}
