# Rules for workflows in this repository

A workflow may appear here only when it meets all of the following:

1. **One deterministic job.** The program does the work. The agent supplies content and runs the published entry.
2. **README** states what the workflow does and what it will not do.
3. **Tests** live under `tests/cases` (and related fixtures). No fixtures borrowed from other workflow ids.
4. **Isolated environment.** Use a temporary Python or TypeScript environment. Dispose of it after the run.
5. **No training off user content.** The workflow does not send the user's content off the machine to train a model.
6. **Published gate.** A workflow appears here only after it is on the public catalog and the zip `sha256` matches the catalog. Drafts do not.

Contributors who change workflow source should follow the same rules. Merging to this repository does not by itself publish a new zip; the catalog and CDN remain authoritative for runnable bytes.
