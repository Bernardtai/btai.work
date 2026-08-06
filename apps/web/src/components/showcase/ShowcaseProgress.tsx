import { cn } from '../../lib/utils';

export type ShowcaseProgressVariant = 'default' | 'success' | 'running';

export type ShowcaseProgressProps = {
  value?: number;
  max?: number;
  label?: string;
  showValue?: boolean;
  variant?: ShowcaseProgressVariant;
  indeterminate?: boolean;
};

export function ShowcaseProgress({
  value = 0,
  max = 100,
  label,
  showValue = true,
  variant = 'default',
  indeterminate = false,
}: ShowcaseProgressProps) {
  const percent = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;

  return (
    <div>
      {label ? <label>{label}</label> : null}
      <div
        className={cn('ref-progress-track', indeterminate && 'ref-progress-indeterminate')}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={indeterminate ? undefined : 100}
        aria-valuenow={indeterminate ? undefined : percent}
        aria-label={label ?? 'Progress'}
      >
        <span
          className={cn(
            'ref-progress-fill',
            variant === 'success' && 'ref-progress-fill-success',
            variant === 'running' && 'ref-progress-fill-running',
          )}
          style={indeterminate ? undefined : { width: `${percent}%` }}
        />
        {showValue && !indeterminate ? (
          <small className="ref-progress-label">{percent}%</small>
        ) : null}
      </div>
    </div>
  );
}
