import type { ConsumerTaskContract } from '../../lib/api';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';

const MIME_LABELS: Record<string, string> = {
  mp4: 'Video',
  png: 'Image',
  jpg: 'Image',
  jpeg: 'Image',
  docx: 'Document',
  pdf: 'PDF',
  mp3: 'Audio',
  wav: 'Audio',
};

function mimeLabel(mime: string): string {
  const ext = mime.split('/').pop() ?? mime;
  return MIME_LABELS[ext.toLowerCase()] ?? ext.toUpperCase();
}

function truncate(s: string, max = 120): string {
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}

/** Remove common model/provider ID patterns from display text. */
function sanitizeText(s: string): string {
  return s
    .replace(/\b(?:gpt-4o?|gpt-4(?:-\d{6})?|claude-sonnet-4-\d{8}|claude-[\w-]+\d{8}|o1(?:-[\w]+)?|o3(?:-[\w]+)?|gemini-[\w]+)\b/gi, '')
    .replace(/\b(?:openai|anthropic|google|deepmind|xai)\s*(?:model)?\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function CrewCtaProjection({ contract }: { contract: ConsumerTaskContract | null }) {
  const locale = useLocale();
  if (!contract) return null;

  const { objective, deliverables, assumptions, must_avoid, confirmation_status } = contract;

  const avoidItems = must_avoid.slice(0, 2);
  const assumptionItems = assumptions.slice(0, 2);

  return (
    <div
      className="mt-2 rounded border border-[var(--color-border,var(--color-ref-muted,#333))] bg-[var(--color-surface,var(--color-ref-surface,#111))] p-3 text-xs text-[var(--color-text,var(--color-ref-text,#ccc))]"
      data-testid="crew-cta-projection"
      role="note"
    >
      {/* Objective */}
      <p className="mb-1">
        <span className="font-medium">{t(locale, 'chat.projectionObjective')}:</span>{' '}
        {truncate(sanitizeText(objective.value))}
      </p>

      {/* Deliverables */}
      {deliverables.length > 0 && (
        <p className="mb-1">
          <span className="font-medium">{t(locale, 'chat.projectionDeliverable')}:</span>{' '}
          {deliverables
            .slice(0, 3)
            .map((d) => `${mimeLabel(d.mime)} · ${sanitizeText(d.purpose)}`)
            .join('; ')}
        </p>
      )}

      {/* Assumptions */}
      {assumptionItems.length > 0 && (
        <p className="mb-1">
          <span className="font-medium">{t(locale, 'chat.projectionAssumptions')}:</span>{' '}
          {assumptionItems.map(sanitizeText).join('; ')}
        </p>
      )}

      {/* Avoid */}
      {avoidItems.length > 0 && (
        <p className="mb-1">
          <span className="font-medium">{t(locale, 'chat.projectionAvoid')}:</span>{' '}
          {avoidItems.map((a) => sanitizeText(a.value)).join('; ')}
        </p>
      )}

      {/* Unconfirmed hint */}
      {confirmation_status === 'unconfirmed' && (
        <p className="text-[var(--color-text-muted,var(--color-ref-muted,#888))]">
          {t(locale, 'chat.projectionUnconfirmed')}
        </p>
      )}
    </div>
  );
}
