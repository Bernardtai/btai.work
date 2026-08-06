import { PixelButton } from '../buttons/PixelButton';
import { ShowcaseDialog } from '../showcase/ShowcaseDialog';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';

export type DeleteChatDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void | Promise<void>;
  pending?: boolean;
  error?: string | null;
};

/** Shared confirm dialog for deleting a chat session (header menu + list row). */
export function DeleteChatDialog({
  open,
  onOpenChange,
  onConfirm,
  pending = false,
  error = null,
}: DeleteChatDialogProps) {
  const locale = useLocale();

  return (
    <ShowcaseDialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        onOpenChange(next);
      }}
      title={t(locale, 'chat.deleteConfirmTitle')}
      description={t(locale, 'chat.deleteConfirmBody')}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {error ? (
            <p className="ref-type-muted mr-auto text-sm text-[var(--color-error)]" role="alert">
              {error}
            </p>
          ) : null}
          <PixelButton
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            {t(locale, 'common.cancel')}
          </PixelButton>
          <PixelButton
            type="button"
            className="!bg-[var(--color-error)] !text-white"
            disabled={pending}
            data-testid="delete-chat-confirm"
            onClick={() => {
              void onConfirm();
            }}
          >
            {pending ? t(locale, 'chat.deleting') : t(locale, 'chat.deleteConfirmAction')}
          </PixelButton>
        </div>
      }
    />
  );
}
