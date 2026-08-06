import { useSyncExternalStore } from 'react';
import {
  cloneMockTask,
  cloneMockWorker,
  defaultMockTaskId,
  mockTasks,
  type MockTask,
  type MockWorkerStep,
} from '../lib/mockTasks';

const listeners = new Set<() => void>();

let tasks: MockTask[] = mockTasks.map(cloneMockTask);
const runTimers = new Map<string, ReturnType<typeof setTimeout>[]>();

function emit() {
  listeners.forEach((listener) => listener());
}

function patchTask(taskId: string, updater: (task: MockTask) => MockTask): MockTask | undefined {
  let next: MockTask | undefined;
  tasks = tasks.map((task) => {
    if (task.id !== taskId) return task;
    next = updater(task);
    return next;
  });
  if (next) emit();
  return next;
}

function clearTimers(taskId: string) {
  const timers = runTimers.get(taskId);
  if (!timers) return;
  timers.forEach(clearTimeout);
  runTimers.delete(taskId);
}

function idleWorkers(workers: MockWorkerStep[]): MockWorkerStep[] {
  return workers.map((worker) => ({
    ...worker,
    status: 'waiting' as const,
  }));
}

function fakeWorkerResult(worker: MockWorkerStep): string {
  const base = worker.result?.trim();
  if (base && !base.toLowerCase().includes('waiting') && !base.toLowerCase().includes('building') && !base.toLowerCase().includes('drafting')) {
    return base;
  }
  return `${worker.name} finished — mock artifact ready.`;
}

function applyWorkerProgress(
  workers: MockWorkerStep[],
  activeIndex: number,
  phase: 'running' | 'done',
): MockWorkerStep[] {
  return workers.map((worker, index) => {
    if (index < activeIndex) {
      return { ...worker, status: 'done' as const, result: fakeWorkerResult(worker) };
    }
    if (index === activeIndex) {
      if (phase === 'done') {
        return { ...worker, status: 'done' as const, result: fakeWorkerResult(worker) };
      }
      return { ...worker, status: 'running' as const };
    }
    return { ...worker, status: 'waiting' as const };
  });
}

export function subscribeTasks(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getTasks(): MockTask[] {
  return tasks;
}

export function getTask(taskId: string | undefined): MockTask | undefined {
  if (!taskId) return undefined;
  return tasks.find((task) => task.id === taskId);
}

export { defaultMockTaskId };

export function setTaskRunInput(taskId: string, runInput: string): void {
  const current = getTask(taskId);
  if (!current || current.status === 'running' || current.status === 'done') return;
  patchTask(taskId, (task) => ({ ...task, runInput }));
}

/** Reset to idle, clear worker progress / result, keep prompt draft. */
export function resetTask(taskId: string): void {
  clearTimers(taskId);
  patchTask(taskId, (task) => ({
    ...task,
    status: 'idle',
    progress: 0,
    workers: idleWorkers(task.workers),
  }));
}

/** Cancel an in-flight mock run. */
export function stopTask(taskId: string): void {
  const current = getTask(taskId);
  if (!current || current.status !== 'running') return;
  resetTask(taskId);
}

/**
 * Re-run: keep the source task intact and spawn a new idle clone
 * (same crew / workers / title / prompt) so the user continues on a fresh task.
 */
export function rerunTask(taskId: string): MockTask | undefined {
  const current = getTask(taskId);
  if (!current) return undefined;

  const newId = `${current.id}-rerun-${Date.now().toString(36)}`;
  const next: MockTask = {
    ...cloneMockTask(current),
    id: newId,
    status: 'idle',
    progress: 0,
    updated: 'Just now',
    totalCredits: undefined,
    runInput: current.runInput,
    workers: current.workers.map((worker) => ({
      ...cloneMockWorker(worker),
      status: 'waiting' as const,
      result: '',
    })),
  };

  tasks = [next, ...tasks];
  emit();
  return next;
}

/** Sequential fake progress across workers. */
export function runTask(taskId: string): boolean {
  const current = getTask(taskId);
  if (!current || current.workers.length === 0) return false;
  if (current.status === 'running' || current.status === 'done') return false;

  clearTimers(taskId);

  const total = current.workers.length;
  patchTask(taskId, (task) => ({
    ...task,
    status: 'running',
    progress: 0,
    workers: idleWorkers(task.workers),
  }));

  const timers: ReturnType<typeof setTimeout>[] = [];
  const stepDuration = 700;
  const gap = 140;

  for (let index = 0; index < total; index += 1) {
    const startAt = index * (stepDuration + gap);
    timers.push(
      setTimeout(() => {
        patchTask(taskId, (task) => ({
          ...task,
          status: 'running',
          progress: Math.round((index / total) * 100),
          workers: applyWorkerProgress(task.workers, index, 'running'),
        }));
      }, startAt),
    );
    timers.push(
      setTimeout(() => {
        const allDone = index === total - 1;
        patchTask(taskId, (task) => ({
          ...task,
          status: allDone ? 'done' : 'running',
          progress: allDone ? 100 : Math.round(((index + 1) / total) * 100),
          workers: applyWorkerProgress(task.workers, index, 'done'),
        }));
      }, startAt + stepDuration),
    );
  }

  runTimers.set(taskId, timers);
  return true;
}

export function downloadTaskResult(taskId: string): boolean {
  const task = getTask(taskId);
  if (!task || task.status !== 'done') return false;

  const lines = [
    `# ${task.title}`,
    '',
    `Crew: ${task.crew}`,
    `Input: ${task.runInput || '(empty)'}`,
    '',
    task.summary,
    '',
    ...task.workers.map((worker, index) => {
      return `${index + 1}. ${worker.name} (${worker.role}): ${worker.result || '—'}`;
    }),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${task.id}-result.txt`;
  anchor.click();
  URL.revokeObjectURL(url);
  return true;
}

export function useTasks(): MockTask[] {
  return useSyncExternalStore(subscribeTasks, getTasks, getTasks);
}

export function useTask(taskId: string | undefined): MockTask | undefined {
  const snapshot = useTasks();
  if (!taskId) return undefined;
  return snapshot.find((task) => task.id === taskId);
}
