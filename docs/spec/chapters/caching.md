# Caching: reusing the work

**Question:** Every call re-sends the whole conversation, and the model reads all of it again. Does
it really redo all that work every time?

**Key idea:** Because of the causal mask, a token's keys and values depend only on the text before
it, so the model can store them: the KV cache. With the cache, each new token costs about the same;
without it, each costs more than the last, and the answer is the same either way. Providers keep the
cache for the exact start of a prompt between calls, so a harness that keeps its opening fixed and
only appends gets cheaper, faster calls; changing anything early invalidates everything after it.
The cache saves work; it doesn't change the answer, and it isn't memory between conversations.
With the cache, a reply is a prefill (the whole prompt in one pass) and then decode (one token at a
time). Prefill is limited by arithmetic and decode by reading the weights from memory, so a long
prompt means a long wait before the first token, which a cached start cuts. A server decodes many
requests in each step; continuous batching gives a finished
reply's seat to a waiting request at once, instead of waiting for the whole batch.

## Widgets

- `KVCacheStepper`: steps through generation with the cache off and on. Off, every new token reruns
  the whole text so far; on, earlier tokens' keys and values are reused and only the new token is
  computed. A counter tallies the work for each, alongside measured time per token.
- `PromptCacheView`: the calls from the recorded chat, each drawn as a bar of clickable blocks
  (system prompt, turns, summary, question), showing which blocks were read from the cache, which
  block broke the prefix, and which earlier blocks had to be recomputed after a break. Selecting
  any block inspects what changed at that slot and how many downstream tokens were recomputed. The
  visitor makes the edits harnesses make (append a turn, change the system prompt, put the time at
  the top, drop or summarize old turns) and sees tokens reused and an illustrative cost.
- `BatchTimeline`: six made-up requests sharing a toy server with three seats, stepped through
  under static or continuous batching. A grid shows what each request does in each step (waits,
  reads its prompt and writes its first token, or writes one more), with the seats busy per step
  and a table comparing the two: steps to finish, seats busy, and average wait for a first token.
  In depth adds the cache memory as pages of 4 tokens, taken as each request's cache grows and
  freed when it finishes, against what reserving room for a 16-token reply would take.

## Data

- Work counts from GPT-2 small's config (`models/canonical.json`).
- Time per token measured offline on one laptop CPU by `scripts/record/caching.py`
  (`static/data/caching/kv-cache.json`), which also checks both runs pick the same tokens.
- Token counts from the recorded chat in [Managing the context](managing-the-context.md), with a
  400-token budget for the drop and summarize edits.
- Provider rules (minimum length, discount, how long a cache lives) cite provider docs with accessed
  dates and are labeled as varying by provider; prices are round, illustrative numbers.
- Real-hardware speeds (prefill against decode, time to first token by prompt length, decode
  slowing with context, a warm cache) quote one MacStories review of the M5 Ultra Mac Studio with
  an accessed date; the Mac's memory bandwidth cites Apple's announcement.
- The batching toy is computed in the browser (`src/lib/harness/batching.ts`) from hand-written
  request lengths in `data.ts`; how real servers schedule and page the cache cites Orca and vLLM.

## Decisions

- Prompts are drawn as blocks rather than rows of token chips, since they are hundreds of tokens
  long, and the view shows tokens processed rather than time to first token.
- One-pass checking of many tokens refers back to [Guessing ahead](speculative-decoding.md).
- Live timing in the browser is on the [roadmap](../roadmap.md).
- Prefill and decode on a big model are prose, not a widget: the site's live models are too small
  for the wait to show. The numbers come from one review, so the text names it, quotes its rates
  rather than deriving them from memory bandwidth (its two machines ran different software and
  model files), and, since it ran each prompt length once, quotes the shortest and longest
  decode rates rather than the trend between them.
- Batching is a section of this chapter rather than a chapter of its own: it follows from the
  cache's memory cost and the cheap one-pass prefill, and most readers call a provider rather than
  run a server. The toy gives every request one step for its prefill and a fixed number of seats,
  both labeled as simplified; In depth explains memory as the real limit.
- [Levels](../levels.md): Simple keeps the measured times, the exact-start rule, and the review's
  speeds in round words. In depth counts
  the token passes against the measured times, works out Qwen's cache with grouped-query attention,
  prices the appending chat, and shows paged cache memory in the batching toy and for Qwen.
