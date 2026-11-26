import { DepGraph } from 'dependency-graph';
import type { TaskSpec, TurboSource, WarningEntry } from './reader';

export interface TaskNode {
  name: string;
  dependsOn: string[];
  externalDependencies: string[];
}

export interface ResolvedGraph {
  nodes: TaskNode[];
  order: string[];
  warnings: WarningEntry[];
}

// 展開 ^ 前綴，保留原始宣告順序。
export function normalizeDependsOn(task: TaskSpec): string[] {
  const value = task.raw.dependsOn;
  if (!Array.isArray(value)) return [];
  return value.map((v) => String(v)).map((v) => (v.startsWith('^') ? v.slice(1) : v));
}

export function resolveGraph(source: TurboSource): ResolvedGraph {
  const graph = new DepGraph({ circular: true });
  const names = source.tasks.map((task) => task.name);
  const known = new Set(names);
  const warnings: WarningEntry[] = [];
  for (const name of names) graph.addNode(name);

  const nodes: TaskNode[] = [];
  for (const task of source.tasks) {
    const all = normalizeDependsOn(task);
    const internal = all.filter((d) => known.has(d) && d !== task.name);
    const external = all.filter((d) => !known.has(d) && d !== task.name);
    for (const dep of internal) graph.addDependency(task.name, dep);
    nodes.push({ name: task.name, dependsOn: all, externalDependencies: external });
  }

  let order: string[] = [];
  try {
    order = graph.overallOrder();
  } catch (err) {
    warnings.push({ code: 'cycle_detected', detail: err instanceof Error ? err.message : String(err) });
    order = [...names].sort();
  }
  const missing = names.filter((name) => !order.includes(name));
  order = [...order, ...missing];
  nodes.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
  return { nodes, order, warnings };
}
