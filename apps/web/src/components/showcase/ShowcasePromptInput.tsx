import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { Mic, Paperclip, X } from 'lucide-react';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { cn } from '../../lib/utils';

export type ShowcasePromptAttachment = {
  id: string;
  name: string;
};

export type ShowcasePromptInputProps = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  rows?: number;
  attachments?: ShowcasePromptAttachment[];
  onAttachmentsChange?: (files: ShowcasePromptAttachment[]) => void;
  /** Right-side controls in the tool row (e.g. Run all / Run worker). */
  trailingActions?: ReactNode;
  className?: string;
  'aria-label'?: string;
};

/** Shared text + speak + attachment composer (TaskPromptCard / chat pattern). */
export function ShowcasePromptInput({
  value,
  onChange,
  disabled = false,
  placeholder,
  rows = 3,
  attachments = [],
  onAttachmentsChange,
  trailingActions,
  className,
  'aria-label': ariaLabel,
}: ShowcasePromptInputProps) {
  const locale = useLocale();
  const fileRef = useRef<HTMLInputElement>(null);
  const [listening, setListening] = useState(false);

  function handleAttachClick() {
    if (disabled) return;
    fileRef.current?.click();
  }

  function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!files.length || !onAttachmentsChange) return;
    const next = [
      ...attachments,
      ...files.map((file) => ({
        id: `att-${crypto.randomUUID().slice(0, 8)}`,
        name: file.name,
      })),
    ];
    onAttachmentsChange(next);
  }

  function removeAttachment(id: string) {
    if (!onAttachmentsChange) return;
    onAttachmentsChange(attachments.filter((item) => item.id !== id));
  }

  return (
    <div className={cn('ref-showcase-form mycrews-run-input', className)}>
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder ?? t(locale, 'home.promptPlaceholder')}
        aria-label={ariaLabel ?? t(locale, 'home.promptTitle')}
        rows={rows}
        disabled={disabled}
      />
      {attachments.length > 0 ? (
        <ul className="mycrews-run-attachments" aria-label={t(locale, 'home.attach')}>
          {attachments.map((file) => (
            <li key={file.id}>
              <span className="truncate">{file.name}</span>
              {!disabled ? (
                <button
                  type="button"
                  className="mycrews-run-attachment-remove"
                  aria-label={t(locale, 'common.close')}
                  onClick={() => removeAttachment(file.id)}
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="ref-showcase-form-actions">
        <div className="ref-showcase-form-tools">
          <button
            className="ref-filter mycrews-tool-btn"
            type="button"
            aria-label={t(locale, 'home.attach')}
            disabled={disabled}
            onClick={handleAttachClick}
          >
            <Paperclip aria-hidden />
          </button>
          <button
            className={cn(
              'ref-filter mycrews-tool-btn',
              listening && 'ref-filter-recording',
            )}
            type="button"
            aria-label={
              listening ? t(locale, 'home.voiceStop') : t(locale, 'home.voiceStart')
            }
            disabled={disabled}
            onClick={() => setListening((current) => !current)}
          >
            <Mic aria-hidden />
          </button>
          <input
            ref={fileRef}
            type="file"
            className="sr-only"
            multiple
            disabled={disabled}
            onChange={handleFiles}
          />
        </div>
        {trailingActions ? (
          <div className="mycrews-run-trailing">{trailingActions}</div>
        ) : null}
      </div>
    </div>
  );
}
