## Benchmark (Aivana vs a general model)

> The Benchmark is in the sidebar for everyone. Comparing needs an account, and each account
> gets 10 comparisons in any 24 hours (each is an Aivana call and a baseline call). The
> [Scenario Test](../README.md#scenario-test) is hidden: to show it, put `VITE_SHOW_LAB_PAGES=1` in
> `frontend/.env.local` (git-ignored) and restart the dev server.

The Benchmark tab (sidebar, below Community) works like a chatbot arena, one
step at a time: you ask a question; Aivana and one general model answer it side by side
as Model A and Model B, in random order and without names (a timer shows while they
work); you vote A is better, B is better, About the same, or Both are bad; then each side
shows which model it was, how long it took and what it cost, your pick is highlighted,
and "Ask another question" starts the next round. Answers are rendered as Markdown. A
scoreboard of your votes is kept in the browser. If a model fails, the round can't be
voted on and both names show straight away, since errors name their model. Votes on
mock replies aren't counted. Set in `backend/.env`:

| Variable | Value |
| --- | --- |
| `BASELINE_MODE` | `mock` (default): canned answers, no key needed. `live`: real calls. |
| `BASELINE_API_KEY` | Key for the baseline provider (Gemini: https://aistudio.google.com/apikey) |
| `BASELINE_BASE_URL` | OpenAI-compatible API root; default Gemini's `https://generativelanguage.googleapis.com/v1beta/openai` |
| `BASELINE_MODEL` | default `gemini-3.5-flash` (`gemini-2.5-flash` is closed to new Gemini accounts) |
| `BASELINE_PRICE_IN_PER_M`, `BASELINE_PRICE_OUT_PER_M` | USD per million input / output tokens, from the provider's price list; without them no cost is shown |

The message is sent unchanged, with no system prompt or format, and each side gets one
call, so speed and cost describe exactly that reply. Speed is measured by the backend
around the call. Aivana's cost is the `usage.credits` it reports (the USD value of a
credit isn't confirmed yet); the baseline's is its token counts times the prices
above. Only one comparison runs at a time, to stay within Aivana's rate limits.
