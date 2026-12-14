import type { ServeRequest } from '#lib/harness/batching.ts';

/** Six made-up requests, queued at once in this order, for `BatchTimeline`. */
export const REQUESTS: readonly ServeRequest[] = [
	{ name: 'A', prompt: 5, reply: 6 },
	{ name: 'B', prompt: 3, reply: 2 },
	{ name: 'C', prompt: 6, reply: 3 },
	{ name: 'D', prompt: 4, reply: 2 },
	{ name: 'E', prompt: 2, reply: 5 },
	{ name: 'F', prompt: 3, reply: 2 }
];

/** Requests the toy server runs together in one step. */
export const SEATS = 3;

/** The cache memory: pages of `PAGE_SIZE` tokens' keys and values (vLLM's default page is 16). */
export const PAGE_SIZE = 4;
export const PAGE_COUNT = 12;

/** The longest reply the toy server allows, which a server without pages reserves room for. */
export const MAX_REPLY = 16;
