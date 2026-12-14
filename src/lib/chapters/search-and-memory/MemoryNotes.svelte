<script lang="ts">
	import { all, useDataset } from '#lib/datasets/use.ts';
	import Loading from '#lib/components/frame/Loading.svelte';
	import WidgetFrame from '#lib/components/frame/WidgetFrame.svelte';
	import Choice from '#lib/components/ui/Choice.svelte';
	import ScrollBox from '#lib/components/ui/ScrollBox.svelte';
	import { formatCount } from '#lib/components/primitives/format.ts';
	import { MEMORY_FACTS, remembered, type NotesKind } from '#lib/harness/memory.ts';
	import { exchangeName } from '#lib/harness/search.ts';

	const data = all([useDataset('agent/context'), useDataset('agent/memory')]);
	type Mode = 'none' | NotesKind | 'searched';
	const MODES: { value: Mode; label: string }[] = [
		{ value: 'none', label: 'No notes' },
		{ value: 'general', label: 'Notes from an open request' },
		{ value: 'specific', label: 'Notes from a specific request' },
		{ value: 'searched', label: 'The whole chat, searched' }
	];
	const DEFAULT: Mode = 'general';
	let mode = $state<Mode>(DEFAULT);
</script>

<WidgetFrame
	title="Notes for next time"
	source={{
		kind: 'recorded',
		model:
			mode === 'searched'
				? 'Qwen2.5-1.5B-Instruct, all-MiniLM-L6-v2, and ms-marco-MiniLM-L6-v2'
				: 'Qwen2.5-1.5B-Instruct'
	}}
	onreset={() => (mode = DEFAULT)}
>
	<Loading promise={data}>
		{#snippet children([context, rec])}
			{@const kept = mode === 'none' || mode === 'searched' ? null : rec.notes[mode]}
			{@const answers = mode === 'searched' ? rec.searched : kept ? kept.answers : rec.without}
			<p class="intro">
				At the end of the long chat about your class, the harness can ask the model to write notes
				for the system prompt of your next chat, or keep the whole chat to search later.
			</p>
			<Choice legend="What the next chat starts with" options={MODES} bind:value={mode} />

			{#if kept}
				<p class="label">The harness asked</p>
				<p class="request">“{kept.request}”</p>
				<p class="label">
					The notes: {formatCount(kept.tokens)} tokens instead of the whole {formatCount(
						rec.chatTokens
					)}-token chat
				</p>
				<ScrollBox label="The notes" framed maxHeight="12rem">
					<p class="notes">{kept.notes}</p>
				</ScrollBox>
			{:else if mode === 'searched'}
				<p class="label">
					No notes: the harness keeps the whole {formatCount(rec.chatTokens)}-token chat. For each
					question, it searches the chat and puts the exchange it finds in the system prompt.
				</p>
			{/if}

			<p class="label">A new chat</p>
			<ol class="answers" aria-live="polite">
				{#each answers as a, i (a.question)}
					{@const ok = remembered(a)}
					<li>
						<p class="question">You: {a.question}</p>
						{#if mode === 'searched'}
							<p class="found">
								Search found: {exchangeName(context.turns[rec.searched[i].found].text)} ({formatCount(
									a.tokens
								)}-token prompt)
							</p>
						{/if}
						<p class="answer">{a.answer}</p>
						<p class="mark" class:ok>
							{ok ? '✓ Right' : '✗ Not what you said'}: the earlier chat said {MEMORY_FACTS[
								a.question
							]}.
						</p>
					</li>
				{/each}
			</ol>
		{/snippet}
	</Loading>
</WidgetFrame>

<style>
	.intro {
		margin-top: 0;
	}

	.label {
		margin: var(--space-3) 0 var(--space-1);
	}

	.request {
		margin: 0;
		font-style: italic;
	}

	.notes {
		margin: 0;
		white-space: pre-wrap;
		font-size: 0.85rem;
	}

	.answers {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		gap: var(--space-3);
	}

	.answers p {
		margin: 0;
	}

	.question {
		font-weight: 600;
	}

	.found {
		font-family: var(--font-sans);
		font-size: 0.8rem;
	}

	.answer {
		padding: var(--space-1) var(--space-3);
		border-left: 3px solid var(--c-harness);
		background: var(--c-harness-tint);
		white-space: pre-wrap;
	}

	.mark {
		font-family: var(--font-sans);
		font-size: 0.8rem;
		color: var(--c-loss-ink);
	}

	.mark.ok {
		color: var(--c-vector-ink);
	}
</style>
