<script lang="ts">
	import StepController from '#lib/components/frame/StepController.svelte';
	import { Stepper } from '#lib/components/frame/stepper.svelte.ts';
	import WidgetFrame from '#lib/components/frame/WidgetFrame.svelte';
	import At from '#lib/components/page/At.svelte';
	import { formatPercent } from '#lib/components/primitives/format.ts';
	import Choice from '#lib/components/ui/Choice.svelte';
	import ScrollBox from '#lib/components/ui/ScrollBox.svelte';
	import Status from '#lib/components/ui/Status.svelte';
	import {
		BATCHING,
		averageWait,
		pagesAt,
		reservedAt,
		schedule,
		seatUse,
		type Batching,
		type StepWork
	} from '#lib/harness/batching.ts';
	import { MAX_REPLY, PAGE_COUNT, PAGE_SIZE, REQUESTS, SEATS } from './data.ts';

	const POLICIES = Object.keys(BATCHING) as Batching[];
	const schedules = Object.fromEntries(
		POLICIES.map((b) => [b, schedule(REQUESTS, SEATS, b)])
	) as Record<Batching, ReturnType<typeof schedule>>;
	const STEPS = Math.max(...POLICIES.map((b) => schedules[b].steps));
	const stepper = new Stepper(STEPS);
	let batching = $state<Batching>('static');

	const s = $derived(schedules[batching]);
	const step = $derived(stepper.index);
	const pages = $derived(pagesAt(REQUESTS, s, Math.min(step, s.steps - 1), PAGE_SIZE, PAGE_COUNT));

	const SYMBOL: Record<StepWork, string> = {
		waiting: '·',
		prefill: '◆',
		decode: '●',
		done: ''
	};
	const SAYS: Record<StepWork, string> = {
		waiting: 'waits',
		prefill: 'reads its prompt',
		decode: 'writes a token',
		done: ''
	};

	function list(names: string[]): string {
		if (names.length < 3) return names.join(' and ');
		return `${names.slice(0, -1).join(', ')}, and ${names.at(-1)}`;
	}

	const doing = (work: StepWork) =>
		REQUESTS.filter((_, i) => s.work[i][step] === work).map((r) => r.name);

	function describeStep(): string {
		if (step >= s.steps) {
			return `Nothing left to run: all six replies were done after ${s.steps} steps.`;
		}
		const joining = doing('prefill');
		const writing = doing('decode');
		const waiting = doing('waiting');
		const parts = [
			joining.length &&
				`${list(joining)} ${joining.length > 1 ? 'read their prompts and write their first tokens' : 'reads its prompt and writes its first token'}`,
			writing.length &&
				`${list(writing)} ${writing.length > 1 ? 'each write' : 'writes'} one more token`
		].filter(Boolean);
		const wait = waiting.length
			? ` ${list(waiting)} ${waiting.length > 1 ? 'wait' : 'waits'}.`
			: '';
		const end = step === s.steps - 1 ? ' That finishes all six replies.' : '';
		return `${parts.join(', while ')}. ${s.running[step]} of ${SEATS} seats busy.${wait}${end}`;
	}

	const held = $derived(pages.filter((p) => p.owner !== null).length);
	const stored = $derived(pages.reduce((sum, p) => sum + p.used, 0));
	const reserved = $derived(step < s.steps ? reservedAt(REQUESTS, s, step, MAX_REPLY) : 0);
	const places = PAGE_COUNT * PAGE_SIZE;
</script>

<WidgetFrame
	title="Sharing one model"
	label="Step through"
	source={{ kind: 'computed' }}
	onreset={() => {
		stepper.reset();
		batching = 'static';
	}}
>
	<Choice
		legend="Batching"
		options={POLICIES.map((b) => ({ value: b, label: BATCHING[b] }))}
		bind:value={batching}
	/>

	<ScrollBox label="What each request does in each step">
		<table class="timeline">
			<caption class="visually-hidden">
				For each request, what it does in each step: waits, reads its prompt, or writes a token
			</caption>
			<thead>
				<tr>
					<th scope="col">Request</th>
					{#each Array.from({ length: STEPS }, (_, t) => t) as t (t)}
						<th scope="col" class="num" class:future={t > step}>{t + 1}</th>
					{/each}
				</tr>
			</thead>
			<tbody>
				{#each REQUESTS as r, i (r.name)}
					<tr>
						<th scope="row">
							{r.name} <span class="len">{r.reply} tokens</span>
						</th>
						{#each Array.from({ length: STEPS }, (_, t) => t) as t (t)}
							{@const w = t <= step && t < s.steps ? s.work[i][t] : 'done'}
							<td class={w}>
								{#if SYMBOL[w]}<span aria-hidden="true">{SYMBOL[w]}</span><span
										class="visually-hidden"
									>
										{SAYS[w]}
									</span>{/if}
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
			<tfoot>
				<tr>
					<th scope="row">Seats busy</th>
					{#each Array.from({ length: STEPS }, (_, t) => t) as t (t)}
						<td class="num" class:idle={t <= step && s.running[t] < SEATS}>
							{t <= step && t < s.steps ? s.running[t] : ''}
						</td>
					{/each}
				</tr>
			</tfoot>
		</table>
	</ScrollBox>
	<ul class="legend" aria-hidden="true">
		<li><span class="prefill">◆</span> reads its prompt and writes its first token</li>
		<li><span class="decode">●</span> writes one more token</li>
		<li><span class="waiting">·</span> waits for a seat</li>
	</ul>

	<Status lines={3}>
		<strong>Step {step + 1}:</strong>
		{describeStep()}
	</Status>

	<table class="data compare">
		<caption>All six requests, with {SEATS} seats</caption>
		<thead>
			<tr>
				<th scope="col"><span class="visually-hidden">Measure</span></th>
				{#each POLICIES as b (b)}
					<th scope="col" class="num" class:chosen={b === batching}>{BATCHING[b]}</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			<tr>
				<th scope="row">Steps to finish them all</th>
				{#each POLICIES as b (b)}
					<td class:chosen={b === batching}>{schedules[b].steps}</td>
				{/each}
			</tr>
			<tr>
				<th scope="row">Seats busy, over all steps</th>
				{#each POLICIES as b (b)}
					<td class:chosen={b === batching}>{formatPercent(seatUse(schedules[b], SEATS))}</td>
				{/each}
			</tr>
			<tr>
				<th scope="row">Average wait for a first token</th>
				{#each POLICIES as b (b)}
					<td class:chosen={b === batching}>{averageWait(schedules[b])} steps</td>
				{/each}
			</tr>
		</tbody>
	</table>

	<At levels="deep">
		<div class="memory">
			<p class="label">Cache memory: {PAGE_COUNT} pages of {PAGE_SIZE} tokens</p>
			<ol class="pages">
				{#each pages as p, k (k)}
					<li class:free={p.owner === null}>
						<span aria-hidden="true" class="owner">
							{p.owner === null ? '' : REQUESTS[p.owner].name}
						</span>
						<span aria-hidden="true" class="places">
							{#each Array.from({ length: PAGE_SIZE }, (_, j) => j) as j (j)}
								<span class="place" class:used={j < p.used}></span>
							{/each}
						</span>
						<span class="visually-hidden">
							Page {k + 1}: {p.owner === null
								? 'free'
								: `${REQUESTS[p.owner].name}, ${p.used} of ${PAGE_SIZE} places used`}
						</span>
					</li>
				{/each}
			</ol>
			<p class="note">
				{#if step >= s.steps}
					Every page is free again.
				{:else}
					During step {step + 1}, the running requests keep {stored} tokens' keys and values in {held}
					pages ({held * PAGE_SIZE} places). Reserving room for each one's prompt and a {MAX_REPLY}-token
					reply would take {reserved} places{reserved > places
						? `, more than the ${places} there are`
						: ''}.
				{/if}
			</p>
		</div>
	</At>

	{#snippet controls()}
		<StepController {stepper} describe={(i) => `Step ${i + 1} of ${STEPS}`} />
	{/snippet}
</WidgetFrame>

<style>
	.timeline {
		border-collapse: collapse;
		font-size: 0.85rem;
	}

	.timeline th,
	.timeline td {
		padding: 2px 6px;
		text-align: center;
		white-space: nowrap;
	}

	.timeline th[scope='row'] {
		font-family: var(--font-sans);
		font-weight: 400;
		text-align: left;
	}

	.timeline thead th,
	.timeline tfoot td {
		font-family: var(--font-sans);
		font-weight: 400;
		font-size: 0.75rem;
		color: var(--ink-muted);
		font-variant-numeric: tabular-nums;
	}

	.timeline tfoot th,
	.timeline tfoot td {
		border-top: 1px solid var(--rule);
		color: var(--ink-muted);
		font-size: 0.75rem;
	}

	.timeline th.future {
		visibility: hidden;
	}

	.len {
		color: var(--ink-muted);
		font-size: 0.75rem;
		margin-inline-start: var(--space-1);
	}

	.timeline tfoot td.idle {
		color: var(--ink);
		font-weight: 700;
	}

	td.prefill,
	.legend .prefill {
		color: var(--c-vector-ink);
	}

	td.decode,
	.legend .decode {
		color: var(--c-token-ink);
	}

	td.waiting,
	.legend .waiting {
		color: var(--ink-muted);
	}

	.legend {
		list-style: none;
		padding: 0;
		margin: var(--space-2) 0 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		font-family: var(--font-sans);
		font-size: 0.8rem;
		color: var(--ink-muted);
	}

	.compare {
		margin-top: var(--space-4);
		max-width: 32rem;
	}

	.compare td {
		white-space: nowrap;
	}

	.compare .chosen {
		font-weight: 700;
		color: var(--ink);
	}

	.memory {
		margin-top: var(--space-4);
	}

	.memory .label {
		margin: 0 0 var(--space-2);
		font-family: var(--font-sans);
		font-size: 0.8rem;
		color: var(--ink-muted);
	}

	.pages {
		list-style: none;
		padding: 0;
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.pages li {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
		padding: 4px;
		min-width: 2.5rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius);
	}

	.pages li.free {
		border-style: dashed;
	}

	.owner {
		font-family: var(--font-sans);
		font-size: 0.75rem;
		min-height: 1.2em;
	}

	.places {
		display: flex;
		gap: 2px;
	}

	.place {
		width: 0.5rem;
		height: 0.5rem;
		border: 1px solid var(--c-vector);
	}

	.place.used {
		background: var(--c-vector);
	}

	.note {
		margin: var(--space-2) 0 0;
		font-size: 0.875rem;
		color: var(--ink-muted);
	}
</style>
