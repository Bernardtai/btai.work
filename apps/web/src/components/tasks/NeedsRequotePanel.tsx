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
  kind: 'geo' | 'capacity' | 'other';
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

const GEO_CODES = new Set(['WORKER_GEO_UNAVAILABLE', 'NEEDS_REQUOTE']);
const CAPACITY_CODES = new Set(['RATE_LIMIT', 'CAPACITY_WAITING', 'QUEUED']);
const CAPACITY_KINDS = new Set(['CAPACITY', 'RATE_LIMIT', 'QUEUED']);

const COPY = {
  en: {
    geo: {
      title: 'This role is not available in your region',
      reason: 'You can use an equivalent role (the price may change) or request a new Quote.',
    },
    capacity: {
      title: 'System is busy',
      reason: 'You are in a queue. Your reserved Credits are held — no action needed.',
    },
    other: {
      title: 'A new Quote is required',
      reason:
        'This route is not available in your current region. Nothing was retried and no different execution option was selected.',
    },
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
    geo: {
      title: '此角色在您的區域暫不可用',
      reason: '您可以改用同等角色（價格可能變），或重新報價。',
    },
    capacity: {
      title: '系統繁忙',
      reason: '您已加入排隊。預留的 Credits 會保留，無需任何操作。',
    },
    other: {
      title: '需要新的 Quote',
      reason: '目前地區無法使用這條執行路徑。系統沒有自動重試，也沒有替你改用其他執行選項。',
    },
    preserved: (count: number) => `已完成的 ${count} 個階段成果仍會保留。`,
    none: '目前沒有回報已完成的階段成果。',
    requote: '重新報價',
    edit: '編輯需求',
    back: '回 Chats／Task',
  },
  'zh-CN': {
    geo: {
      title: '此角色在您的区域暂不可用',
      reason: '您可以改用同等角色（价格可能变），或重新报价。',
    },
    capacity: {
      title: '系统繁忙',
      reason: '您已加入排队。预留的 Credits 会保留，无需任何操作。',
    },
    other: {
      title: '需要新的 Quote',
      reason: '目前地区无法使用这条执行路径。系统没有自动重试，也没有替你改用其他执行选项。',
    },
    preserved: (count: number) => `已完成的 ${count} 个阶段成果仍会保留。`,
    none: '目前没有回报已完成的阶段成果。',
    requote: '重新报价',
    edit: '修改需求',
    back: '回 Chats／Task',
  },
} satisfies Record<
  Locale,
  {
    geo: { title: string; reason: string };
    capacity: { title: string; reason: string };
    other: { title: string; reason: string };
    preserved: (count: number) => string;
    none: string;
    requote: string;
    edit: string;
    back: string;
  }
>;

function classifyFailure(input: NeedsRequoteInput): 'geo' | 'capacity' | 'other' | null {
  const code = (input.error_code ?? input.failure_envelope?.error_code ?? '').toUpperCase();
  if (GEO_CODES.has(code)) return 'geo';
  if (CAPACITY_CODES.has(code)) return 'capacity';
  const envelope = input.failure_envelope;
  if (!envelope) return null;
  if (envelope.needs_requote === true) return 'geo';
  const kind = (envelope.failure_kind ?? '').toUpperCase();
  if (CAPACITY_KINDS.has(kind)) return 'capacity';
  if (kind === 'NEEDS_REQUOTE') return 'geo';
  return null;
}

function isTypedNeedsRequote(input: NeedsRequoteInput): boolean {
  return classifyFailure(input) !== null;
}

export function buildNeedsRequoteView(input: NeedsRequoteInput): NeedsRequoteView | null {
  const kind = classifyFailure(input);
  if (!kind) return null;

  const artifacts = new Set([
    ...(input.failure_envelope?.completed_artifact_ids ?? []),
    ...(input.checkpoints ?? []).map((checkpoint) => checkpoint.artifact_id),
  ]);
  const copy = COPY[input.locale];
  const branch = copy[kind];
  return {
    kind,
    title: branch.title,
    reason: branch.reason,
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
  const isCapacity = view.kind === 'capacity';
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
      {isCapacity ? (
        <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
          <PixelButton variant="secondary" className="min-h-11 w-full" onClick={onBack}>
            {view.actions.back}
          </PixelButton>
        </div>
      ) : (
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
      )}
    </section>
  );
}
