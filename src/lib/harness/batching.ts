/** A request waiting for a reply: how many tokens its prompt has and how many its reply will. */
export interface ServeRequest {
	name: string;
	prompt: number;
	reply: number;
}

export const BATCHING = {
	static: 'Static',
	continuous: 'Continuous'
} as const;
export type Batching = keyof typeof BATCHING;

/**
 * What a request does in one step: waits in the queue, reads its prompt and writes its first token
 * (prefill), writes one more token (decode), or nothing, because it hasn't arrived or is done.
 */
export type StepWork = 'waiting' | 'prefill' | 'decode' | 'done';

export interface Schedule {
	/** Steps until every request has its whole reply. */
	steps: number;
	/** `work[request][step]`. */
	work: StepWork[][];
	/** The step each request starts in, counting from 0: the steps it waited. */
	start: number[];
	/** The step each request writes its last token in. */
	finish: number[];
	/** How many requests run in each step. */
	running: number[];
}

/**
 * Runs `requests`, all queued at once in this order, through a model that writes one token for each
 * of up to `seats` requests per step. Static batching starts a new batch only when every request in
 * the current one is done; continuous batching fills a seat as soon as its request is done.
 */
export function schedule(
	requests: readonly ServeRequest[],
	seats: number,
	batching: Batching
): Schedule {
	if (seats < 1) throw new Error('A batch needs at least one seat');
	const start = requests.map(() => -1);
	const written = requests.map(() => 0);
	const work: StepWork[][] = requests.map(() => []);
	const running: number[] = [];
	let queue = requests.map((_, i) => i);
	let active: number[] = [];

	for (let step = 0; queue.length || active.length; step++) {
		if (batching === 'continuous' || active.length === 0) {
			const joining = queue.slice(0, seats - active.length);
			queue = queue.slice(joining.length);
			for (const i of joining) start[i] = step;
			active = [...active, ...joining];
		}
		running.push(active.length);
		requests.forEach((_, i) => {
			if (active.includes(i)) {
				work[i].push(written[i] === 0 ? 'prefill' : 'decode');
				written[i]++;
			} else {
				work[i].push(start[i] === -1 ? 'waiting' : 'done');
			}
		});
		// A finished request's seat stays empty under static batching until the batch is done.
		active = active.filter((i) => written[i] < requests[i].reply);
	}

	const finish = work.map((row) => row.findLastIndex((w) => w === 'prefill' || w === 'decode'));
	return { steps: running.length, work, start, finish, running };
}

/** Share of the seats, over all steps, that wrote a token. */
export function seatUse(s: Schedule, seats: number): number {
	return s.running.reduce((a, b) => a + b, 0) / (s.steps * seats);
}

/** Average number of steps a request waits before its first token. */
export function averageWait(s: Schedule): number {
	return s.start.reduce((a, b) => a + b, 0) / s.start.length;
}

/**
 * Keys and values a request holds in the cache during the step it writes token `written` (counting
 * from 1): its prompt and every token it wrote before this one. Its last token is never run, so it
 * never adds to the cache.
 */
export function cachedTokens(request: ServeRequest, written: number): number {
	return request.prompt + written - 1;
}

/** One page of cache memory: which request holds it, if any, and how many of its places are used. */
export interface Page {
	owner: number | null;
	used: number;
}

/**
 * The cache memory during `step` of `s`, split into `pageCount` pages of `pageSize` tokens. A request
 * takes the lowest free page whenever its last page fills, and gives all its pages back once its reply
 * is done, so a request's pages need not sit next to each other.
 */
export function pagesAt(
	requests: readonly ServeRequest[],
	s: Schedule,
	step: number,
	pageSize: number,
	pageCount: number
): Page[] {
	const pages: Page[] = Array.from({ length: pageCount }, () => ({ owner: null, used: 0 }));
	const held: number[][] = requests.map(() => []);
	for (let t = 0; t <= step && t < s.steps; t++) {
		requests.forEach((request, i) => {
			if (s.work[i][t] !== 'prefill' && s.work[i][t] !== 'decode') return;
			const tokens = cachedTokens(request, t - s.start[i] + 1);
			while (held[i].length * pageSize < tokens) {
				const free = pages.findIndex((p) => p.owner === null);
				if (free === -1) throw new Error(`Out of cache pages at step ${t + 1}`);
				pages[free].owner = i;
				held[i].push(free);
			}
			held[i].forEach((p, k) => {
				pages[p].used = Math.min(pageSize, tokens - k * pageSize);
			});
		});
		if (t === step) break;
		requests.forEach((_, i) => {
			if (s.finish[i] !== t) return;
			for (const p of held[i]) pages[p] = { owner: null, used: 0 };
			held[i] = [];
		});
	}
	return pages;
}

/**
 * Places held during `step` by reserving, for every running request, room for its prompt and the
 * longest reply it may write, as servers did before pages.
 */
export function reservedAt(
	requests: readonly ServeRequest[],
	s: Schedule,
	step: number,
	maxReply: number
): number {
	return requests.reduce((sum, request, i) => {
		const w = s.work[i][step];
		return w === 'prefill' || w === 'decode' ? sum + request.prompt + maxReply : sum;
	}, 0);
}
