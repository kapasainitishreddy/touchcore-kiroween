# TouchCore completion checklist

- [x] Pure event runtime with snapshots, input adapters, undo/redo/import/export/fork.
- [x] Hero Trials (game) and Science Playground (teaching model) in **separate application folders** sharing a single engine.
- [x] Document API contract with runnable copy/paste example, events schema, exceptions and cleaning up adapters. (`touchcore/docs/ENGINE_API.md`)
- [x] Build a first-time-user starter template/generator. (`touchcore/templates/starter-app/`, exercised by `tests/touchcore-starter.test.mjs`)
- [x] Add a judge-facing Start with TouchCore path (`touchcore/start/index.html`): one-command generator, run URL, a same-core-API comparison of both apps and the generated third app, and a two-minute QA route. (`tests/touchcore-start.test.mjs`)
- [ ] Test whether 2–3 developers can make a third app from the starter template without meeting the author. Template is author-built and ready for that trial; the trial itself is not done.
- [ ] Stress test invalid data, imported maliciously crafted payload, event caps, focus with text inputs and touch cancellation.
- [ ] Capture actual Kiro spec-to-code and test improvements, rather than describing prewritten `.kiro` files as execution history.
- [ ] Public repo with root `.kiro/`, two app folders and detectable open-source license; separate deployed URLs or accessible routes.
- [ ] Real 2:40 demo and Devpost confirmation.
