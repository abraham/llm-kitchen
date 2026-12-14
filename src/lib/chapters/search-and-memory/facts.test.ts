import { describe, expect, it } from 'vitest';
import { readDataset } from '#lib/datasets/read.ts';
import type { ContextSession } from '#lib/harness/agent.ts';
import { RERANK_TOP, search } from '#lib/harness/search.ts';
import { remembered } from '#lib/harness/memory.ts';

describe('search and memory', () => {
	const c: ContextSession = readDataset('agent/context');

	describe('words or meaning', () => {
		const questions = readDataset('agent/search').questions;
		const results = questions.map((q) =>
			search(
				q,
				c.turns.map((t) => t.text),
				c.turns.map((t) => t.vector)
			)
		);
		const right = (key: 'keyword' | 'meaning' | 'both' | 'reranked') =>
			results.filter((r, i) => r[key].order[0] === questions[i].about).length;

		it('words find Sam, Leo, and the crown; meaning finds "kitty", a word in no exchange', () => {
			const byWords = (i: number) => results[i].keyword.order[0] === questions[i].about;
			const byMeaning = (i: number) => results[i].meaning.order[0] === questions[i].about;
			const ask = (text: string) => questions.findIndex((q) => q.question.includes(text));
			for (const w of ['Sam', 'Leo', 'crown']) {
				expect(byWords(ask(w)), w).toBe(true);
				expect(byMeaning(ask(w)), w).toBe(false);
			}
			expect(results[ask('kitty')].keyword.order).toEqual([]);
			expect(byMeaning(ask('kitty'))).toBe(true);
			expect(c.turns.some((t) => /kitty/i.test(t.text))).toBe(false);
		});

		it('the crown pulls meaning toward Humpty Dumpty', () => {
			const crown = results[questions.findIndex((q) => q.question.includes('crown'))];
			expect(c.turns[crown.meaning.order[0]].text).toContain('Humpty Dumpty');
		});

		it('merged: 4 of 5; words alone 4; meaning alone 2', () => {
			expect([right('both'), right('keyword'), right('meaning')]).toEqual([4, 4, 2]);
		});

		it('Leo: star rhyme 1/62 + 1/61 ≈ 0.0325 beats Leo’s 1/61 + 1/63 ≈ 0.0323', () => {
			const i = questions.findIndex((q) => q.question.includes('Leo'));
			const r = results[i];
			const star = c.turns.findIndex((t) => t.text.includes('Twinkle'));
			expect(r.both.order[0]).toBe(star);
			expect(r.keyword.order.indexOf(star)).toBe(1);
			expect(r.meaning.order.indexOf(questions[i].about)).toBe(2);
			expect(r.both.scores[star]).toBeCloseTo(1 / 62 + 1 / 61, 10);
			expect(r.both.scores[star].toFixed(4)).toBe('0.0325');
			expect(r.both.scores[questions[i].about].toFixed(4)).toBe('0.0323');
		});

		it('reranking the merged top three: 5 of 5; Leo 99.8% against the star’s 0.4%', () => {
			expect(RERANK_TOP).toBe(3);
			expect(right('reranked')).toBe(5);
			const i = questions.findIndex((q) => q.question.includes('Leo'));
			const r = results[i];
			const star = c.turns.findIndex((t) => t.text.includes('Twinkle'));
			expect(r.reranked.order.slice(0, 2)).toEqual([questions[i].about, star]);
			expect((r.reranked.scores[questions[i].about] * 100).toFixed(1)).toBe('99.8');
			expect((r.reranked.scores[star] * 100).toFixed(1)).toBe('0.4');
			expect(questions[i].rerank[questions[i].about].toFixed(2)).toBe('6.22');
			expect(r.reranked.scores[questions[i].about].toFixed(3)).toBe('0.998');
		});

		it('kitty: the reranker still picks the cat rhyme, but scores all three below 0.1%', () => {
			const i = questions.findIndex((q) => q.question.includes('kitty'));
			const r = results[i];
			expect(r.reranked.order).toHaveLength(3);
			expect(r.reranked.order[0]).toBe(questions[i].about);
			for (const j of r.reranked.order) expect(r.reranked.scores[j]).toBeLessThan(0.001);
		});
	});

	describe('remembering between chats', () => {
		const m = readDataset('agent/memory');
		const names = ['Lily', 'Omar', 'Priya', 'Sam', 'Mei', 'Leo'];
		const rhymeOf = (name: string) =>
			c.turns
				.find((t) => t.task.startsWith(`${name},`))!
				.task.split('\n\n')[1]
				.split(/[,;]/)[0];
		const line = (name: string) =>
			m.notes.specific.notes.split('\n').find((l) => l.startsWith(`Name: ${name},`)) ?? '';

		it('the chat is the recorded one, and every question’s fact is in it', () => {
			expect(m.system).toBe(c.system);
			expect(rhymeOf('Sam')).toBe('Humpty Dumpty sat on a wall');
			expect(rhymeOf('Omar')).toBe('Mary had a little lamb');
			expect(c.turns[0].task).toMatch(/^Lily,.*the cat/s);
		});

		it('without notes, nothing is remembered', () => {
			expect(m.without.filter(remembered)).toHaveLength(0);
			for (const a of m.without) expect(a.answer).toMatch(/I'm sorry/);
		});

		it('open notes: only Mei, made-up astronomy, and none of the three answers', () => {
			const notes = m.notes.general.notes;
			expect(names.filter((n) => notes.includes(n))).toEqual(['Mei']);
			expect(notes).toMatch(/astronomy camp next summer/);
			expect(notes).toMatch(/books about space/);
			expect(c.turns.some((t) => /astronomy|camp/i.test(t.task + t.answer))).toBe(false);
			expect(m.notes.general.answers.filter(remembered)).toHaveLength(0);
		});

		it('specific notes: three right, Sam gets Mei’s star, Mei gets Leo’s clock, no Humpty Dumpty', () => {
			for (const n of ['Lily', 'Omar', 'Priya']) expect(line(n), n).toContain(rhymeOf(n));
			expect(line('Sam')).toContain(rhymeOf('Mei').split(',')[0]);
			expect(line('Mei')).toMatch(/Hickory dickory dock/i);
			expect(rhymeOf('Leo')).toMatch(/^Hickory dickory dock/);
			expect(m.notes.specific.notes).not.toMatch(/Humpty/);
			const answers = m.notes.specific.answers;
			expect(answers.map(remembered)).toEqual([true, true, false]);
			expect(answers[2].answer).toMatch(/Sam loves the rhyme "Twinkle, twinkle/);
		});

		it('in depth: notes 193 and 221 tokens against 616; Omar’s prompt 25 → 254', () => {
			expect([m.notes.general.tokens, m.notes.specific.tokens, m.chatTokens]).toEqual([
				193, 221, 616
			]);
			expect(m.without[1].tokens).toBe(25);
			expect(m.notes.specific.answers[1].tokens).toBe(254);
		});

		it('the whole chat, searched: the chapter’s search finds each right exchange, 3 of 3 right', () => {
			const about = ['Lily', 'Omar', 'Sam'].map((n) =>
				c.turns.findIndex((t) => t.task.startsWith(`${n},`))
			);
			m.searched.forEach((a, i) => {
				expect(a.question).toBe(m.without[i].question);
				expect(a.found, a.question).toBe(about[i]);
				const r = search(
					a,
					c.turns.map((t) => t.text),
					c.turns.map((t) => t.vector)
				);
				expect(r.reranked.order[0], a.question).toBe(a.found);
			});
			expect(m.searched.map(remembered)).toEqual([true, true, true]);
			expect(m.searched[2].answer).toMatch(/Humpty Dumpty/);
		});

		it('in depth: a searched prompt is 128 tokens for Omar, against 254 with notes', () => {
			expect(m.searched.map((a) => a.tokens)).toEqual([188, 128, 128]);
		});
	});
});
