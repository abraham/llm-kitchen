import { describe, expect, it } from 'vitest';
import { pagesAt, schedule, type ServeRequest } from './batching.ts';

const requests: ServeRequest[] = [
	{ name: 'A', prompt: 2, reply: 4 },
	{ name: 'B', prompt: 2, reply: 1 },
	{ name: 'C', prompt: 2, reply: 2 }
];

describe('schedule', () => {
	it('static batching starts the next batch only when the whole batch is done', () => {
		const s = schedule(requests, 2, 'static');
		expect(s.start).toEqual([0, 0, 4]);
		expect(s.running).toEqual([2, 1, 1, 1, 1, 1]);
		expect(s.work[2]).toEqual(['waiting', 'waiting', 'waiting', 'waiting', 'prefill', 'decode']);
	});

	it('continuous batching gives a freed seat to the next request in the following step', () => {
		const s = schedule(requests, 2, 'continuous');
		expect(s.start).toEqual([0, 0, 1]);
		expect(s.running).toEqual([2, 2, 2, 1]);
		expect(s.finish).toEqual([3, 0, 2]);
	});

	it('writes each reply in full and never runs more requests than seats', () => {
		for (const b of ['static', 'continuous'] as const) {
			const s = schedule(requests, 2, b);
			requests.forEach((r, i) => {
				expect(s.work[i].filter((w) => w === 'prefill' || w === 'decode')).toHaveLength(r.reply);
			});
			expect(Math.max(...s.running)).toBeLessThanOrEqual(2);
		}
	});
});

describe('pagesAt', () => {
	it('adds a page only when the last is full, and hands freed pages to the next request', () => {
		const s = schedule(requests, 2, 'continuous');
		// Step 1: A and B hold their 2-token prompts, one page of 2 each.
		expect(pagesAt(requests, s, 0, 2, 4).map((p) => [p.owner, p.used])).toEqual([
			[0, 2],
			[1, 2],
			[null, 0],
			[null, 0]
		]);
		// Step 2: B is done, and its page goes to A, whose cache has outgrown its first; C joins.
		expect(pagesAt(requests, s, 1, 2, 4).map((p) => [p.owner, p.used])).toEqual([
			[0, 2],
			[0, 1],
			[2, 2],
			[null, 0]
		]);
	});

	it('fails when the requests need more pages than there are', () => {
		const s = schedule(requests, 2, 'continuous');
		expect(() => pagesAt(requests, s, 0, 2, 1)).toThrow(/Out of cache pages/);
	});
});
