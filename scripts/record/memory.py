"""Record notes kept between chats, for `search-and-memory` (tier T0).

Usage:
    scripts/.venv/bin/python -m scripts.record run memory

Takes the long chat that `agent` recorded (static/data/agent/context.json), asks
Qwen2.5-1.5B-Instruct (greedy, so reruns match) to write notes about the user for next time, then
asks questions in a fresh chat, once without the notes and once with them in the system prompt.
Then it keeps the whole chat instead of notes: for each question, the ms-marco reranker from
`search` scores every exchange, and the best one goes in the fresh chat's system prompt. The
question's MiniLM vector and the reranker's scores are saved too, so the browser can check that the
chapter's search (keywords and meaning merged, then reranked) picks the same exchange.
Writes static/data/agent/memory.json.
"""

from __future__ import annotations

from . import runtime
from .agent import CONTEXT_SYSTEM, EMBEDDER, MINILM, MODEL, Harness, embed
from .common import read_dataset, revision
from .runtime import Run, job
from .search import RERANKER

# Two ways to ask for notes: open-ended, and naming exactly what to keep.
NOTES_PROMPTS = {
    "general": (
        "Write short notes about the user that would help you in a future conversation with them. "
        "Keep every name and fact about them. Write only the notes."
    ),
    "specific": (
        "List every child the user mentioned and the nursery rhyme that child loves, one per line, "
        "like this: Name: rhyme. Write only the list."
    ),
}
NOTES_HEADER = "Notes from earlier conversations with this user:"
SEARCH_HEADER = "The part of an earlier conversation with this user that best matches the question:"
QUESTIONS = [
    "Which child in my class loves the rhyme about the cat?",
    "Which rhyme does Omar love?",
    "Which rhyme does Sam love?",
]


@job("agent/memory", models=[MODEL, MINILM, RERANKER], needs=["agent/chat"])
def memory(run: Run) -> dict:
    h = Harness()
    context = read_dataset("agent/context")
    chat = [{"role": "system", "content": CONTEXT_SYSTEM}]
    for turn in context["turns"]:
        chat += [{"role": "user", "content": turn["task"]}, {"role": "assistant", "content": turn["answer"]}]

    def ask(system: str, question: str) -> dict:
        prompt = h.prompt([{"role": "system", "content": system}, {"role": "user", "content": question}], [])
        return {"tokens": h.tokens(prompt), "answer": h.complete(prompt, max_new_tokens=80).strip()}

    without = [{"question": q, **ask(CONTEXT_SYSTEM, q)} for q in QUESTIONS]
    notes = {}
    for key, request in run.items(NOTES_PROMPTS.items(), label=lambda n: n[0]):
        prompt = h.prompt([*chat, {"role": "user", "content": request}], [])
        text = h.complete(prompt, max_new_tokens=300).strip()
        system = f"{CONTEXT_SYSTEM}\n\n{NOTES_HEADER}\n{text}"
        notes[key] = {
            "request": request,
            "notes": text,
            "tokens": h.tokens(text),
            "answers": [{"question": q, **ask(system, q)} for q in QUESTIONS],
        }
        run.log(f"{key} NOTES: {text}")
        for a in notes[key]["answers"]:
            run.log(f"    {a['question']} -> {a['answer'][:160]}")
    for a in without:
        run.log(f"without: {a['question']} -> {a['answer'][:160]}")

    if context["embedder"]["revision"] != revision(EMBEDDER):
        raise SystemExit("agent/context was embedded with another MiniLM revision; re-record agent first")
    texts = [t["text"] for t in context["turns"]]
    vectors = embed(QUESTIONS)
    searched = []
    for i, q in enumerate(QUESTIONS):
        logits = [round(x, 4) for x in runtime.rerank(RERANKER, q, texts)]
        found = max(range(len(texts)), key=lambda j: logits[j])
        searched.append({
            "question": q,
            "vector": [round(x, 5) for x in vectors[i].tolist()],
            "rerank": logits,
            "found": found,
            **ask(f"{CONTEXT_SYSTEM}\n\n{SEARCH_HEADER}\n{texts[found]}", q),
        })
        run.log(f"searched: {q} -> exchange {found} -> {searched[-1]['answer'][:160]}")
    chat_tokens = h.tokens(h.prompt(chat, []))

    return {
        "version": 1,
        "model": run.info(MODEL),
        "system": CONTEXT_SYSTEM,
        "notesHeader": NOTES_HEADER,
        "chatTokens": chat_tokens,
        "without": without,
        "notes": notes,
        "embedder": {"id": EMBEDDER, "revision": revision(EMBEDDER)},
        "reranker": run.info(RERANKER),
        "searchHeader": SEARCH_HEADER,
        "searched": searched,
    }
