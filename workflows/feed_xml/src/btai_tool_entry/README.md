# feed_xml planner draft

Run:

```bash
python feed_xml.py --input items.json --format rss --output feed.xml
python feed_xml.py --sample-build --repo-root <AI-BTAI root>
```

Setup:
- Python 3.9+
- No external packages required
- No network access

Input:
- items.json is either `[{...}]` or `{"items":[...], "title":"...", "link":"...", "description":"...", "language":"..."}`
- Each item needs `title`; `link`, `description`, and `pubDate` are optional.

Output:
- feed.xml in UTF-8
- format=rss emits RSS 2.0
- format=atom emits Atom 1.0
- This tool never fetches URLs.
