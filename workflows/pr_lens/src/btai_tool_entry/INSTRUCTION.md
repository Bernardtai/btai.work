# pr_lens planning draft

Run: python pr_lens.py --diff input.diff --out out/
Setup: pip install unidiff networkx mdutils deepdiff markdown
Outputs: architecture.graph.json, walkthrough.md, optional preview.html
No paid LLM, no remote push, no NAS serving zip, no full worktree scan.
HTML preview uses https://btai.work/sheet.css and <main class="sheet">.
