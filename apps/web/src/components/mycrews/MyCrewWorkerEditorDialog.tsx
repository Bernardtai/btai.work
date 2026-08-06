import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { TextArea } from '../forms/FormFields';
import { PixelButton } from '../buttons/PixelButton';
import { ShowcaseDialog } from '../showcase/ShowcaseDialog';
import { MiniavsAvatar } from '../avatars/MiniavsAvatar';
import { useLocale } from '../../hooks/useLocale';
import { t, type Locale } from '../../i18n';
import { cn } from '../../lib/utils';
import {
  getBaseWorker,
  getWorkerAbilityTiers,
  MEDIA_FORMATS,
  resolveActiveRateTiers,
  resolveDefaultAbilityRate,
  type AbilityTier,
  type CreditRate,
  type MediaFormat,
  type MockCrewStep,
  type RateTier,
  type StepConfigPatch,
  type StepOutputConfig,
} from '../../state/myCrewsStore';

export type MyCrewWorkerEditorDialogProps = {
  open: boolean;
  step: MockCrewStep | null;
  onOpenChange: (open: boolean) => void;
  onApply: (patch: StepConfigPatch) => void;
};

export function formatCreditRateLabel(locale: Locale, rate: CreditRate): string {
  const amount = String(rate.amount);
  if (rate.kind === 'token') {
    return t(locale, 'myCrews.builder.creditRate.token').replace('{n}', amount);
  }
  if (rate.kind === 'image') {
    return t(locale, 'myCrews.builder.creditRate.image').replace('{n}', amount);
  }
  if (rate.kind === 'audio') {
    return t(locale, 'myCrews.builder.creditRate.audio').replace('{n}', amount);
  }
  if (rate.kind === 'video') {
    return t(locale, 'myCrews.builder.creditRate.video').replace('{n}', amount);
  }
  return t(locale, 'myCrews.builder.creditRate.unit')
    .replace('{n}', amount)
    .replace('{unit}', rate.unitLabel ?? 'unit');
}

function formatAbilityTierRate(locale: Locale, tier: AbilityTier): string {
  return formatCreditRateLabel(locale, {
    kind: tier.rateKind,
    amount: tier.credits,
    unitLabel: tier.unitLabel,
  });
}

function formatLabel(locale: Locale, format: MediaFormat): string {
  return t(locale, `myCrews.builder.format.${format}`);
}

function toggleFormat(list: MediaFormat[], format: MediaFormat): MediaFormat[] {
  if (list.includes(format)) {
    if (list.length <= 1) return list;
    return list.filter((item) => item !== format);
  }
  return [...list, format];
}

function FormatChipGroup({
  locale,
  label,
  value,
  onChange,
}: {
  locale: Locale;
  label: string;
  value: MediaFormat[];
  onChange: (next: MediaFormat[]) => void;
}) {
  return (
    <fieldset className="mycrews-format-fieldset">
      <legend className="ref-type-muted mb-1.5 text-sm">{label}</legend>
      <div className="mycrews-format-chip-row" role="group" aria-label={label}>
        {MEDIA_FORMATS.map((format) => {
          const selected = value.includes(format);
          return (
            <button
              key={format}
              type="button"
              className={cn(
                'mycrews-format-chip',
                selected && 'mycrews-format-chip--selected',
              )}
              aria-pressed={selected}
              onClick={() => onChange(toggleFormat(value, format))}
            >
              {formatLabel(locale, format)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function OutputConfigGroup({
  locale,
  tiers,
  value,
  onChange,
}: {
  locale: Locale;
  tiers: RateTier[];
  value: string | undefined;
  onChange: (tierId: string) => void;
}) {
  if (tiers.length === 0) return null;

  const byFormat = MEDIA_FORMATS.map((format) => ({
    format,
    tiers: tiers.filter((tier) => tier.appliesTo === format),
  })).filter((group) => group.tiers.length > 0);

  return (
    <div className="mycrews-output-config grid gap-3">
      {byFormat.map(({ format, tiers: formatTiers }) => (
        <fieldset key={format} className="mycrews-format-fieldset">
          <legend className="ref-type-muted mb-1.5 text-sm">
            {t(locale, 'myCrews.builder.outputConfigLabel').replace(
              '{format}',
              formatLabel(locale, format),
            )}
          </legend>
          <div
            className="mycrews-format-chip-row"
            role="radiogroup"
            aria-label={formatLabel(locale, format)}
          >
            {formatTiers.map((tier) => {
              const selected = value === tier.id;
              return (
                <button
                  key={tier.id}
                  type="button"
                  className={cn(
                    'mycrews-format-chip mycrews-config-chip',
                    selected && 'mycrews-format-chip--selected',
                  )}
                  aria-checked={selected}
                  role="radio"
                  onClick={() => onChange(tier.id)}
                >
                  <span>{tier.label}</span>
                  <span className="mycrews-config-chip-meta">
                    {tier.credits} cr
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

/** Dialog editor for one crew worker (replaces right-side drawer in detail flow). */
export function MyCrewWorkerEditorDialog({
  open,
  step,
  onOpenChange,
  onApply,
}: MyCrewWorkerEditorDialogProps) {
  const locale = useLocale();
  const [draftPrompt, setDraftPrompt] = useState('');
  const [draftInputFormats, setDraftInputFormats] = useState<MediaFormat[]>([
    'text',
  ]);
  const [draftOutputFormats, setDraftOutputFormats] = useState<MediaFormat[]>([
    'text',
  ]);
  const [draftOutputConfig, setDraftOutputConfig] = useState<StepOutputConfig>(
    {},
  );
  const [infoExpanded, setInfoExpanded] = useState(false);

  useEffect(() => {
    if (!open || !step) return;
    setDraftPrompt(step.prompt);
    setDraftInputFormats([...step.inputFormats]);
    const formats = [...step.outputFormats];
    setDraftOutputFormats(formats);
    const worker = getBaseWorker(step.workerId);
    const tiers = resolveActiveRateTiers(worker, formats);
    const config: StepOutputConfig = { ...(step.outputConfig ?? {}) };
    if (
      tiers.length > 0 &&
      !tiers.some((tier) => tier.id === config.resolution)
    ) {
      config.resolution = tiers[0].id;
    }
    setDraftOutputConfig(config);
    setInfoExpanded(false);
  }, [open, step]);

  const baseWorker = step ? getBaseWorker(step.workerId) : undefined;
  const title = step
    ? t(locale, 'myCrews.builder.editStep').replace('{name}', step.workerName)
    : t(locale, 'myCrews.edit');
  const bestFor = baseWorker
    ? t(locale, baseWorker.bestForKey)
    : t(locale, 'myCrews.defaultDesc');
  const personaName = baseWorker
    ? t(locale, baseWorker.personaNameKey)
    : '';
  const personalDesc = baseWorker
    ? t(locale, baseWorker.personalDescKey)
    : '';

  const abilityTiers = useMemo(
    () => getWorkerAbilityTiers(baseWorker),
    [baseWorker],
  );

  const configTiers = useMemo(
    () => resolveActiveRateTiers(baseWorker, draftOutputFormats),
    [baseWorker, draftOutputFormats],
  );

  const summaryRate = useMemo(
    () => resolveDefaultAbilityRate(baseWorker),
    [baseWorker],
  );

  const rateLabel = formatCreditRateLabel(locale, summaryRate);

  function handleOutputFormatsChange(next: MediaFormat[]) {
    setDraftOutputFormats(next);
    const tiers = resolveActiveRateTiers(baseWorker, next);
    if (tiers.length === 0) {
      setDraftOutputConfig({});
      return;
    }
    const stillValid = tiers.some(
      (tier) => tier.id === draftOutputConfig.resolution,
    );
    if (!stillValid) {
      setDraftOutputConfig({ resolution: tiers[0].id });
    }
  }

  function handleApply() {
    if (!step) return;
    onApply({
      prompt: draftPrompt,
      inputFormats: draftInputFormats,
      outputFormats: draftOutputFormats,
      outputConfig: draftOutputConfig,
    });
    onOpenChange(false);
  }

  return (
    <ShowcaseDialog
      open={open && Boolean(step)}
      onOpenChange={onOpenChange}
      title={title}
      description={bestFor}
      variant="sheet"
      headerAside={
        baseWorker ? (
          <button
            type="button"
            className={cn(
              'mycrews-rate-button',
              infoExpanded && 'mycrews-rate-button--expanded',
            )}
            aria-expanded={infoExpanded}
            aria-controls="mycrews-worker-info"
            aria-label={
              infoExpanded
                ? t(locale, 'myCrews.builder.rateCollapse')
                : t(locale, 'myCrews.builder.rateExpand')
            }
            onClick={() => setInfoExpanded((prev) => !prev)}
          >
            <span>{rateLabel}</span>
            {infoExpanded ? (
              <ChevronUp className="mycrews-rate-button-icon" aria-hidden />
            ) : (
              <ChevronDown className="mycrews-rate-button-icon" aria-hidden />
            )}
          </button>
        ) : null
      }
      footer={
        <div className="ref-dialog-actions ref-dialog-actions--spread">
          <button
            className="ref-dialog-ghost"
            type="button"
            onClick={() => onOpenChange(false)}
          >
            {t(locale, 'common.cancel')}
          </button>
          <PixelButton type="button" variant="secondary" onClick={handleApply}>
            {t(locale, 'myCrews.builder.applyWorker')}
          </PixelButton>
        </div>
      }
    >
      <div className="grid gap-4">
        {baseWorker && infoExpanded ? (
          <div
            id="mycrews-worker-info"
            className="mycrews-worker-info-card"
            role="region"
            aria-label={t(locale, 'myCrews.builder.workerInfoTitle')}
          >
            <div className="mycrews-worker-info-identity">
              <span className="mycrews-worker-info-avatar" aria-hidden>
                <MiniavsAvatar
                  seed={baseWorker.avatarSeed}
                  size={44}
                  alt={personaName}
                />
              </span>
              <div className="min-w-0">
                <p className="mycrews-worker-info-name m-0">{personaName}</p>
                <p className="mycrews-worker-info-bestfor m-0">
                  {t(locale, 'myCrews.builder.bestForLabel')}: {bestFor}
                </p>
              </div>
            </div>
            <dl className="mycrews-worker-info-meta">
              <div>
                <dt>{t(locale, 'myCrews.builder.creditRateTitle')}</dt>
                <dd>
                  {abilityTiers.length > 0 ? (
                    <ul className="mycrews-worker-info-rates">
                      {abilityTiers.map((tier) => (
                        <li key={tier.id}>
                          <span>{t(locale, tier.labelKey)}</span>
                          <strong>{formatAbilityTierRate(locale, tier)}</strong>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    rateLabel
                  )}
                </dd>
              </div>
              <div>
                <dt>{t(locale, 'myCrews.builder.personalDescLabel')}</dt>
                <dd className="mycrews-worker-info-personal">{personalDesc}</dd>
              </div>
            </dl>
          </div>
        ) : null}

        <FormatChipGroup
          locale={locale}
          label={t(locale, 'myCrews.builder.inputFormatLabel')}
          value={draftInputFormats}
          onChange={setDraftInputFormats}
        />

        <TextArea
          label={t(locale, 'myCrews.builder.promptLabel')}
          value={draftPrompt}
          onChange={(event) => setDraftPrompt(event.target.value)}
          rows={5}
        />

        <FormatChipGroup
          locale={locale}
          label={t(locale, 'myCrews.builder.outputFormatLabel')}
          value={draftOutputFormats}
          onChange={handleOutputFormatsChange}
        />

        <OutputConfigGroup
          locale={locale}
          tiers={configTiers}
          value={draftOutputConfig.resolution}
          onChange={(resolution) =>
            setDraftOutputConfig({ ...draftOutputConfig, resolution })
          }
        />
      </div>
    </ShowcaseDialog>
  );
}
