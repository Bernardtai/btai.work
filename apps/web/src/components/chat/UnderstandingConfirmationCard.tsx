/** Diagnostic-only: safe projection UI — not rendered in production ChatScreen. */
import { CheckCircle2, CircleHelp } from 'lucide-react';
import type { ConsumerTaskContract } from '../../lib/api';
import { PixelButton } from '../buttons/PixelButton';

type Locale = 'en' | 'zh-TW' | 'zh-CN';

const COPY = {
  en: {
    title: 'Confirm understanding',
    confirmed: 'Confirmed by you',
    unconfirmed: 'Not confirmed',
    objective: 'Objective',
    inputs: 'Inputs and limitations',
    deliverables: 'Deliverables',
    include: 'Must include',
    avoid: 'Must avoid',
    acceptance: 'Quality checks',
    preferences: 'Quality, budget, and latency',
    assumptions: 'System assumptions',
    unknowns: 'Unconfirmed facts',
    user: 'User confirmed',
    inferred: 'System inferred',
    none: 'None specified',
    confirm: 'Confirm understanding',
    modify: 'Modify request',
    partial: 'Partially understood',
  },
  'zh-TW': {
    title: '理解確認',
    confirmed: '已由你確認',
    unconfirmed: '尚未確認',
    objective: '目標',
    inputs: '輸入與限制',
    deliverables: '交付物',
    include: '必須包含',
    avoid: '必須避免',
    acceptance: '品質檢查',
    preferences: '品質、預算與速度偏好',
    assumptions: '系統推測',
    unknowns: '尚未確認事項',
    user: '使用者已確認',
    inferred: '系統推測',
    none: '未指定',
    confirm: '確認理解',
    modify: '修改需求',
    partial: '部分理解',
  },
  'zh-CN': {
    title: '理解确认',
    confirmed: '已由你确认',
    unconfirmed: '尚未确认',
    objective: '目标',
    inputs: '输入与限制',
    deliverables: '交付物',
    include: '必须包含',
    avoid: '必须避免',
    acceptance: '质量检查',
    preferences: '质量、预算与速度偏好',
    assumptions: '系统推测',
    unknowns: '尚未确认事项',
    user: '用户已确认',
    inferred: '系统推测',
    none: '未指定',
    confirm: '确认理解',
    modify: '修改需求',
    partial: '部分理解',
  },
} as const;

function FactList({
  facts,
  empty,
  labels,
}: {
  facts: ConsumerTaskContract['must_include'];
  empty: string;
  labels: { user: string; inferred: string };
}) {
  if (facts.length === 0) return <p className="ref-type-muted text-sm">{empty}</p>;
  return (
    <ul className="min-w-0 space-y-1">
      {facts.map((fact, index) => (
        <li className="min-w-0 break-words text-sm" key={`${fact.value}-${index}`}>
          {fact.value}{' '}
          <span className="ref-type-muted text-xs">
            ({fact.confirmation === 'user_confirmed' ? labels.user : labels.inferred})
          </span>
        </li>
      ))}
    </ul>
  );
}

function deliverableLabel(
  deliverable: ConsumerTaskContract['deliverables'][number],
  locale: Locale,
): string {
  const format = deliverable.mime.includes('wordprocessingml')
    ? 'DOCX'
    : deliverable.mime.includes('pdf')
      ? 'PDF'
      : deliverable.mime;
  const purpose =
    deliverable.purpose === 'editable_business_proposal'
      ? locale === 'en'
        ? 'editable proposal'
        : locale === 'zh-CN'
          ? '可编辑提案'
          : '可編輯提案'
      : deliverable.purpose.replaceAll('_', ' ');
  return `${format} · ${purpose}`;
}

function preferenceLabel(value: string, locale: Locale): string {
  const labels: Record<string, [string, string, string]> = {
    economy: ['Economy', '精簡', '精简'],
    balanced: ['Balanced', '平衡', '平衡'],
    premium: ['Premium', '高品質', '高质量'],
    lowest_cost: ['Lowest cost', '優先節省 Credits', '优先节省 Credits'],
    highest_quality: ['Highest quality', '優先品質', '优先质量'],
    fast: ['Fast', '優先速度', '优先速度'],
    normal: ['Normal timing', '一般速度', '一般速度'],
  };
  const label = labels[value];
  if (!label) return value.replaceAll('_', ' ');
  return locale === 'en' ? label[0] : locale === 'zh-CN' ? label[2] : label[1];
}

export function UnderstandingConfirmationCard({
  contract,
  locale,
  canConfirm,
  busy = false,
  onConfirm,
  onModify,
}: {
  contract: ConsumerTaskContract;
  locale: Locale;
  canConfirm: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onModify: () => void;
}) {
  const copy = COPY[locale];
  const confirmed = contract.confirmation_status === 'confirmed';
  const assumptions = [...new Set(contract.assumptions)];
  const unconfirmed = [...new Set(contract.unconfirmed_facts)];

  return (
    <section
      className="ref-panel my-3 min-w-0 space-y-4 overflow-hidden p-4"
      aria-labelledby="understanding-card-title"
      aria-live="polite"
      data-testid="understanding-confirmation-card"
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id="understanding-card-title" className="ref-type-h3">
            {copy.title}
          </h3>
          <p className="ref-type-muted mt-1 flex items-center gap-1.5 text-sm">
            {confirmed ? (
              <CheckCircle2 className="size-4 shrink-0 text-[var(--color-success)]" aria-hidden />
            ) : (
              <CircleHelp className="size-4 shrink-0 text-[var(--color-warning)]" aria-hidden />
            )}
            {confirmed ? copy.confirmed : copy.unconfirmed}
          </p>
        </div>
      </div>

      <dl className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="min-w-0 sm:col-span-2">
          <dt className="font-semibold">{copy.objective}</dt>
          <dd className="mt-1 break-words text-sm">
            {contract.objective.value}{' '}
            <span className="ref-type-muted text-xs">
              ({contract.objective.confirmation === 'user_confirmed' ? copy.user : copy.inferred})
            </span>
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="font-semibold">{copy.inputs}</dt>
          <dd className="mt-1">
            {contract.inputs.length ? (
              <ul className="space-y-1">
                {contract.inputs.map((input, index) => (
                  <li className="break-words text-sm" key={`${input.role}-${index}`}>
                    {input.coverage || input.role}
                    {input.understanding_status === 'partial' ? ` — ${copy.partial}` : ''}
                    {input.limitations.map((limitation) => ` — ${limitation}`).join('')}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="ref-type-muted text-sm">{copy.none}</p>
            )}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="font-semibold">{copy.deliverables}</dt>
          <dd className="mt-1">
            <ul className="space-y-1">
              {contract.deliverables.map((deliverable, index) => (
                <li className="break-words text-sm" key={`${deliverable.purpose}-${index}`}>
                  {deliverableLabel(deliverable, locale)}
                </li>
              ))}
            </ul>
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="font-semibold">{copy.include}</dt>
          <dd className="mt-1">
            <FactList facts={contract.must_include} empty={copy.none} labels={copy} />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="font-semibold">{copy.avoid}</dt>
          <dd className="mt-1">
            <FactList facts={contract.must_avoid} empty={copy.none} labels={copy} />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="font-semibold">{copy.acceptance}</dt>
          <dd className="mt-1">
            <FactList facts={contract.acceptance} empty={copy.none} labels={copy} />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="font-semibold">{copy.preferences}</dt>
          <dd className="mt-1 break-words text-sm">
            {preferenceLabel(contract.preferences.quality_tier, locale)} ·{' '}
            {preferenceLabel(contract.preferences.optimize_for, locale)}
            {contract.preferences.max_credits != null
              ? ` · ${contract.preferences.max_credits.toLocaleString()} Credits`
              : ''}
            {contract.preferences.latency_preference
              ? ` · ${preferenceLabel(contract.preferences.latency_preference, locale)}`
              : ''}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="font-semibold">{copy.assumptions}</dt>
          <dd className="mt-1">
            <ul className="space-y-1">
              {(assumptions.length ? assumptions : [copy.none]).map((item) => (
                <li className="break-words text-sm" key={item}>
                  {item}
                </li>
              ))}
            </ul>
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="font-semibold">{copy.unknowns}</dt>
          <dd className="mt-1">
            <ul className="space-y-1">
              {(unconfirmed.length ? unconfirmed : [copy.none]).map((item) => (
                <li className="break-words text-sm" key={item}>
                  {item}
                </li>
              ))}
            </ul>
          </dd>
        </div>
      </dl>

      <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
        {!confirmed && canConfirm ? (
          <PixelButton
            className="min-h-11 w-full"
            loading={busy}
            onClick={onConfirm}
            data-testid="understanding-confirm"
          >
            {copy.confirm}
          </PixelButton>
        ) : null}
        <PixelButton
          variant="secondary"
          className="min-h-11 w-full"
          disabled={busy}
          onClick={onModify}
          data-testid="understanding-modify"
        >
          {copy.modify}
        </PixelButton>
      </div>
    </section>
  );
}
