import { LoaderCircle } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '../../lib/utils';

export type SequenceChipStatus = 'running' | 'done' | 'failed' | 'waiting';

const chipColor: Record<SequenceChipStatus, string> = {
  done: 'ref-chip-green',
  running: 'ref-chip-yellow ref-chip-seq-running',
  waiting: 'ref-chip-blue',
  failed: 'ref-chip-red',
};

/**
 * Step chip. Renders as a non-button surface by default so it can sit inside
 * parent <button> rows (WorkerResultsPanel) without nested-button hydration errors.
 * Only becomes an interactive button when `onClick` is provided.
 */
export function ShowcaseSequenceChipButton({
  sequence,
  status,
  onClick,
}: {
  sequence: number;
  status: SequenceChipStatus;
  onClick?: () => void;
}) {
  const interactive = typeof onClick === 'function';
  const className = cn('ref-chip ref-chip-seq-btn', chipColor[status]);
  const body = (
    <>
      {status === 'running' ? (
        <LoaderCircle className="ref-spinning-icon ref-chip-seq-icon" aria-hidden />
      ) : null}
      <span className="ref-chip-title">Step</span>
      <span className="ref-chip-meta">
        {status === 'done'
          ? 'Done'
          : status === 'running'
            ? 'Active'
            : status === 'failed'
              ? 'Failed'
              : 'Next'}
      </span>
    </>
  );

  if (interactive) {
    return (
      <motion.button
        type="button"
        className={className}
        data-level={sequence}
        aria-label={`Step ${sequence}`}
        onClick={onClick}
        whileHover={{ scale: 1.04 }}
        whileTap={{ scale: 0.96 }}
      >
        {body}
      </motion.button>
    );
  }

  return (
    <motion.div
      className={className}
      data-level={sequence}
      aria-label={`Step ${sequence}`}
    >
      {body}
    </motion.div>
  );
}
