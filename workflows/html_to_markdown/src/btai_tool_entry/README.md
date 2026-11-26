# html_to_markdown (planning draft)

## Setup
Python 3.11+.
No third-party packages.

## Run
python html_to_markdown.py ../page.html -o page.md

## Contract
- Input: single HTML page.
- Output: page.md with headings, links, tables.
- Does not do readability/boilerplate removal.
- Language: generated labels follow user language when provided, else data/source language.
