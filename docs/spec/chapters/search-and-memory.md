# Search and memory

**Question:** Retrieval found the cat rhyme by its meaning. Is meaning always the best way to
search, and what can the harness keep once the chat is over?

**Key idea:** Keyword search finds a question's exact words, such as names and codes; search by
meaning finds the same idea in other words. Each misses what the other finds, so many systems run
both and merge the results by rank, and a reranker, a model that reads the question with each of
the top few results, can reorder them. A new chat starts empty: memory features save notes outside
the model and put them into later prompts, so a wrong note is repeated in every chat after. Notes
are a guess made before any question; keeping the whole chat and searching it when a question
comes avoids the guess, and lets notes be checked against it.

## Widgets

- `SearchCompare`: pick one of five questions about the long chat from
  [Managing the context](managing-the-context.md). Three ranked lists show the six exchanges by
  keyword score (BM25, computed in the browser), by cosine similarity of MiniLM vectors, merged
  by reciprocal rank fusion, and the merged list's top three reordered by a reranker's recorded
  scores, with the exchange the question is about marked.
- `MemoryNotes`: what a new chat starts with: no notes, notes the model wrote when asked openly,
  notes it wrote when asked for each child and rhyme, or the whole chat, searched for each
  question. Shows the request, the notes and their size against the whole chat (or, when
  searched, the exchange found and the prompt's size), and the new chat's answers to three
  questions, each marked against what the earlier chat said.

## Data

The chat is the one recorded by `scripts/record/agent.py` (`static/data/agent/context.json`). The
questions' vectors are recorded by `scripts/record/search.py` (`static/data/agent/search.json`)
with the same MiniLM revision, along with the ms-marco-MiniLM-L6-v2 reranker's raw score (a logit)
for every question and exchange, and the rankings computed in `src/lib/harness/search.ts`, which
turns the logits into 0-to-1 scores with the logistic function. The notes
and the new chats' answers are recorded by `scripts/record/memory.py`
(`static/data/agent/memory.json`) from the same chat. For the searched option it also records
each question's MiniLM vector and the reranker's score for every exchange, puts the reranker's
best exchange in the new chat's system prompt, and records the answers; a test checks that the
chapter's own search (merged, then reranked) picks the same exchange.

## Decisions

- Split from [Managing the context](managing-the-context.md) so each chapter has one key idea and
  one main widget. It stays in Harnesses: both keyword search and notes saved by the harness need
  no tools.
- The search questions were chosen to show each method failing: "kitty" shares no word with any
  exchange, names and "crown" defeat MiniLM, and Leo's question defeats the merged list too. The
  text reports all five outcomes.
- The reranker reads only the merged list's top three, as real systems rerank only a first
  search's top results; it gets all five, and the text says so. "Kitty" is kept as the case where it
  picks the right exchange but scores every candidate below 0.1%, to show that a score, unlike a
  rank, can say nothing fits. Scoring every pair is recorded, so no reranker runs in the browser.
- Search by the agent itself (choosing when and what to search) is in
  [Designing an agent](designing-agents.md), since it needs tools.
- The memory notes are written by the same small model and kept even though both sets are wrong
  in places: open-ended notes invent an astronomy profile, specific notes swap two rhymes. The text
  uses them to show that a wrong note is repeated in every later chat. Memory the model manages
  itself is mentioned with MemGPT here and covered in [Designing an agent](designing-agents.md),
  since it needs tools.
- The searched option is chosen by the harness, not the model, so it stays tool-free like the rest
  of the chapter. Python picks the exchange with the reranker over all six exchanges, rather than
  reimplementing BM25; the test proves the browser's merged-then-reranked search agrees. Its
  point, from Anthropic's agent-memory post and the sleep-time compute paper, is that notes are a
  guess made before the question, while a search waits for it. Hatchery's "bitter lesson for agent
  memory" post makes the same argument but is not cited: its benchmarks are the vendor's own.
- Dreaming (rereading saved transcripts between sessions to fix notes) is told through Anthropic's
  Pokémon example, with no widget.
- [Levels](../levels.md): Simple keeps the search results and the notes' outcomes, without BM25's
  details or the Anthropic figures. In depth gives the BM25 formula, reciprocal rank fusion with
  Leo's scores, the reranker's logistic score and why it reads only the top few, and what notes
  cost against a searched prompt.
