# Contributing

Fixed rules make each decision, so each change to a rule needs proof.

1. Open an issue with the facts: the tool, the arguments, the answer that you got and the answer that you expect.
2. Add a test that fails without your change.
3. Run `npm run typecheck` and `npm test`.

These principles stay the same:

- Each tool reads only. No tool sends an order, signs or writes a file.
- An error never looks like a pass.
- The rules stay in firmion-desk and firmion-risk, and not in this server.

`src/index.ts` has the tools and the server, and `src/cli.ts` starts it. `tests/agree.test.ts` checks that firmion-desk and firmion-risk make the same decisions.
