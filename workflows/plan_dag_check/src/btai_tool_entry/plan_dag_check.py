#!/usr/bin/env python3
'''plan_dag_check: validate a local task DAG and emit deterministic JSON.'''
from __future__ import annotations

import argparse
import json
from collections import defaultdict
from heapq import heappush, heappop
from pathlib import Path

SCHEMA = 'plan_dag_report/1'

def write_reject(output_dir, error):
    output_dir.mkdir(parents=True, exist_ok=True)
    payload = {'error': error, 'ok': False}
    text = json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True) + '\n'
    (output_dir / 'reject.json').write_text(text, encoding='utf-8')

def validate_input(raw):
    if not isinstance(raw, dict):
        raise ValueError('Input root must be a JSON object.')
    if 'tasks' not in raw:
        raise ValueError("Input JSON is missing required key 'tasks'")
    tasks = raw['tasks']
    if not isinstance(tasks, list) or not tasks:
        raise ValueError("Field 'tasks' must be a non-empty array.")
    seen = set()
    for t in tasks:
        if not isinstance(t, dict):
            raise ValueError('Each task must be an object.')
        tid = t.get('id')
        if not isinstance(tid, str) or not tid:
            raise ValueError('Each task id must be a non-empty string.')
        if tid in seen:
            raise ValueError(f'Duplicate task id: {tid!r}')
        seen.add(tid)
    edges = raw.get('edges', [])
    if edges is None:
        edges = []
    if not isinstance(edges, list):
        raise ValueError("Field 'edges' must be an array when present.")
    for e in edges:
        if not isinstance(e, dict):
            raise ValueError('Each edge must be an object.')
        if not isinstance(e.get('from'), str) or not isinstance(e.get('to'), str):
            raise ValueError('Each edge must have string fields from and to.')
    return tasks, edges

def normalize_cycle(cycle):
    min_i = min(range(len(cycle)), key=lambda i: cycle[i])
    return tuple(cycle[min_i:] + cycle[:min_i])

def find_cycles(nodes, adj):
    cycles = set()
    node_set = set(nodes)
    for start in nodes:
        stack = [(start, [start])]
        while stack:
            u, path = stack.pop()
            for v in adj.get(u, []):
                if v == start and len(path) > 1:
                    cycles.add(normalize_cycle(path))
                elif v not in path and v in node_set:
                    stack.append((v, path + [v]))
    return [list(c) for c in sorted(cycles, key=lambda c: (c[0], c))]

def topological_order(tasks, adj, indeg):
    order_index = {t['id']: i for i, t in enumerate(tasks)}
    heap = []
    for tid in order_index:
        if indeg[tid] == 0:
            heappush(heap, (order_index[tid], tid))
    result = []
    while heap:
        _, u = heappop(heap)
        result.append(u)
        for v in adj.get(u, []):
            indeg[v] -= 1
            if indeg[v] == 0:
                heappush(heap, (order_index[v], v))
    return result

def longest_path_length(tasks, adj, topo):
    if not tasks:
        return 0
    dist = {t['id']: 1 for t in tasks}
    for u in topo:
        for v in adj.get(u, []):
            if dist[u] + 1 > dist[v]:
                dist[v] = dist[u] + 1
    return max(dist.values()) if dist else 0

def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument('--input', required=True)
    parser.add_argument('--output-dir', required=True)
    args = parser.parse_args(argv)
    out = Path(args.output_dir)
    try:
        text = Path(args.input).read_text(encoding='utf-8')
        raw = json.loads(text)
    except json.JSONDecodeError as exc:
        write_reject(out, f'Input is not valid JSON: {exc}')
        return 0
    except OSError as exc:
        write_reject(out, f'Could not read input file: {exc}')
        return 0
    try:
        tasks, edges = validate_input(raw)
    except ValueError as exc:
        write_reject(out, str(exc))
        return 0
    task_ids = {t['id'] for t in tasks}
    order_index = {t['id']: i for i, t in enumerate(tasks)}
    self_loops = []
    seen_loops = set()
    unknown = []
    for i, e in enumerate(edges):
        f, t = e['from'], e['to']
        if f == t and f in task_ids and f not in seen_loops:
            self_loops.append(f)
            seen_loops.add(f)
        if f not in task_ids or t not in task_ids:
            unknown.append({'index': i, 'from': f, 'to': t})
    adj = defaultdict(list)
    indeg = {tid: 0 for tid in task_ids}
    for e in edges:
        f, t = e['from'], e['to']
        if f in task_ids and t in task_ids:
            adj[f].append(t)
            indeg[t] += 1
    for u in adj:
        adj[u].sort(key=lambda v: order_index[v])
    nodes = [t['id'] for t in tasks]
    cycles = find_cycles(nodes, adj)
    if cycles:
        topo = None
        longest = None
    else:
        topo = topological_order(tasks, adj, indeg.copy())
        if len(topo) != len(tasks):
            topo = None
            longest = None
        else:
            longest = longest_path_length(tasks, adj, topo)
    report = {
        'ok': True,
        'schema': SCHEMA,
        'task_count': len(tasks),
        'edge_count': len(edges),
        'self_loops': self_loops,
        'unknown_edge_refs': unknown,
        'cycles': cycles,
        'topological_order': topo,
        'longest_path_length': longest,
    }
    out.mkdir(parents=True, exist_ok=True)
    (out / 'plan_dag_report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
