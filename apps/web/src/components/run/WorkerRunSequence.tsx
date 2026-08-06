/**
 * Product-facing alias for showcase ChatWorkerSequence.
 * Prefer this import from chat / task / mycrew so we can evolve the shared API
 * without renaming every showcase demo import.
 */
export {
  ChatWorkerSequence as WorkerRunSequence,
  type ChatWorkerSequenceLabels as WorkerRunSequenceLabels,
  type ChatWorkerSequenceMode as RunSequenceMode,
  type ChatWorkerStatus as WorkerRunStatus,
  type ChatWorkerStep as WorkerRunStep,
} from '../showcase/ChatWorkerSequence';
