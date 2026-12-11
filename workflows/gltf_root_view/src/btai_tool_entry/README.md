# gltf_root_view planning draft

Setup:
- npm init -y
- npm install @gltf-transform/core commander fs-extra
- npm install -D tsx typescript @types/node

Run:
- npx tsx src/main.ts --input ./input.gltf --view nodes --output ./result.json
- npx tsx src/main.ts --input ./input.txt --view materials --output-dir ./out

Output:
- result.json contract with input, view, count, names, language, warnings
- matching .md summary next to result.json

Scope notes:
- Only one glTF input is read.
- No network, no directory scanning, no multi-file batch.
- view must be nodes, meshes, materials, or animations.
