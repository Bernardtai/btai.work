import { FileCheck2, MapPinOff } from 'lucide-react';
import { PixelButton } from '../buttons/PixelButton';

type Locale = 'en' | 'zh-TW' | 'zh-CN';

type NeedsRequoteInput = {
  locale: Locale;
  error_code?: string | null;
  error_message?: string | null;
  failure_envelope?: {
    error_code?: string;
    failure_kind?: string;
    needs_requote?: boolean;
    completed_artifact_ids?: string[];
    recovery_choices?: readonly string[];
  } | null;
  checkpoints?: Array<{ artifact_id: string }> | null;
};

export type NeedsRequoteView = {
  title: string;
  reason: string;
  preservation: string;
  checkpointCount: number;
  actions: {
    requote: string;
    edit: string;
    back: string;
  };
};

const COPY = {
  en: {
    title: 'A new Quote is required',
    reason:
      'This route is not available in your current region. Nothing was retried and no different execution option was selected.',
    preserved: (count: number) =>
      count === 1
        ? '1 completed checkpoint is still preserved.'
        : `${count} completed checkpoints are still preserved.`,
    none: 'No completed checkpoint was reported.',
    requote: 'Get a new Quote',
    edit: 'Edit requirement',
    back: 'Back to Chats / Tasks',
  },
  'zh-TW': {
    title: '需要新的 Quote',
    reason: '目前地區無法使用這條執行路徑。系統沒有自動重試，也沒有替你改用其他執行選項。',
    preserved: (count: number) => `已完成的 ${count} 個階段成果仍會保留。`,
    none: '目前沒有回報已完成的階段成果。',
    requote: '重新 Quote',
    edit: '編輯需求',
    back: '回 Chats／Task',
  },
  'zh-CN': {
    title: '需要新的 Quote',
    reason: '目前地区无法使用这条执行路径。系统没有自动重试，也没有替你改用其他执行选项。',
    preserved: (count: number) => `已完成的 ${count} 个阶段成果仍会保留。`,
    none: '目前没有回报已完成的阶段成果。',
    requote: '重新 Quote',
    edit: '修改需求',
    back: '回 Chats／Task',
  },
} satisfies Record<
  Locale,
  {
    title: string;
    reason: string;
    preserved: (count: number) => string;
    none: string;
    requote: string;
    edit: string;
    back: string;
  }
>;

function isTypedNeedsRequote(input: NeedsRequoteInput): boolean {
  const code = (input.error_code ?? input.failure_envelope?.error_code ?? '').toUpperCase();
  if (code === 'NEEDS_REQUOTE' || code === 'WORKER_GEO_UNAVAILABLE') return true;
  const envelope = input.failure_envelope;
  if (!envelope) return false;
  if (envelope.needs_requote === true) return true;
  const kind = (envelope.failure_kind ?? '').toUpperCase();
  return kind === 'NEEDS_REQUOTE';
}

export function buildNeedsRequoteView(input: NeedsRequoteInput): NeedsRequoteView | null {
  if (!isTypedNeedsRequote(input)) return null;

  const artifacts = new Set([
    ...(input.failure_envelope?.completed_artifact_ids ?? []),
    ...(input.checkpoints ?? []).map((checkpoint) => checkpoint.artifact_id),
  ]);
  const copy = COPY[input.locale];
  return {
    title: copy.title,
    reason: copy.reason,
    preservation: artifacts.size > 0 ? copy.preserved(artifacts.size) : copy.none,
    checkpointCount: artifacts.size,
    actions: {
      requote: copy.requote,
      edit: copy.edit,
      back: copy.back,
    },
  };
}

export function NeedsRequotePanel({
  view,
  onRequote,
  onEdit,
  onBack,
}: {
  view: NeedsRequoteView;
  onRequote: () => void;
  onEdit: () => void;
  onBack: () => void;
}) {
  return (
    <section
      className="ref-panel mt-4 min-w-0 space-y-3 overflow-hidden p-4"
      role="alert"
      aria-live="assertive"
      aria-labelledby="needs-requote-title"
      data-testid="needs-requote-panel"
    >
      <div className="flex min-w-0 items-start gap-3">
        <MapPinOff className="mt-0.5 size-5 shrink-0 text-[var(--color-warning)]" aria-hidden />
        <div className="min-w-0">
          <h2 id="needs-requote-title" className="ref-type-h3 break-words">
            {view.title}
          </h2>
          <p className="ref-type-muted mt-1 break-words text-sm">{view.reason}</p>
        </div>
      </div>
      <p className="flex min-w-0 items-start gap-2 break-words text-sm">
        <FileCheck2 className="mt-0.5 size-4 shrink-0 text-[var(--color-success)]" aria-hidden />
        <span>{view.preservation}</span>
      </p>
      <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3">
        <PixelButton className="min-h-11 w-full" onClick={onRequote}>
          {view.actions.requote}
        </PixelButton>
        <PixelButton variant="secondary" className="min-h-11 w-full" onClick={onEdit}>
          {view.actions.edit}
        </PixelButton>
        <PixelButton variant="ghost" className="min-h-11 w-full" onClick={onBack}>
          {view.actions.back}
        </PixelButton>
      </div>
    </section>
  );
}
