# simpleenglish — STE Verification Record Normalizer

Deterministic stdlib-only planner draft.

## Setup
Python 3.11+ (stdlib only).

## Run
python normalize_simpleenglish.py --capture capture.txt --outdir .

Outputs result.json on success. On validation failure writes reject.json with ok:false and does not write result.json.

## Input format
One `Label: value` per line. Required labels: Verification ID, Candidate, Assessor, Date, Standard, Result, Score, Valid until. Optional: Notes.
