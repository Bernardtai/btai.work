# pymdown_critic_markup_strip planning draft

First-version offline draft for workflow `pymdown_critic_markup_strip`. No network, no content authoring, no classification or style choices.

## Run

```bash
python3 planning/work/pymdown_critic_markup_strip/pymdown_critic_markup_strip.py <input> --output-dir <output_dir>
```

`<input>` may be a `doc.md` file or a directory containing `doc.md`. The tool writes `<output_dir>/stripped.md` as UTF-8.

## Behavior

Uses accept-mode CriticMarkup stripping following facelessuser/pymdown-extensions token conventions:

- `{++ addition ++}` -> keep inner text
- `{-- deletion --}` -> remove
- `{~~ old ~> new ~~}` -> keep new text
- `{== highlight ==}` -> keep inner text
- `{>> comment <<}` -> remove

The markdown body preserves the source document language; it is not translated.
