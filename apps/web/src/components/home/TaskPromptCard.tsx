import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, ChevronRight, LoaderCircle, Mic, Paperclip, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import {
  CLOUD_ATTACH_ACCEPT,
  useCloudAttachments,
} from '../../hooks/useCloudAttachments';
import { chatSessionPath, APP_HOME_PATH } from '../../lib/routes';
import { userDisplayName } from '../../lib/userDisplay';
import { createChatSession } from '../chat/chatSessions';
import { useShowcaseToast } from '../showcase/ShowcaseToast';
import { UserAvatar } from '../shell/UserAvatar';
import {
  featuredOfficialCrewExamples,
  localizedExampleField,
} from '../../lib/officialCrewExamples';

const PLANNING_DELAY_MS = 1800;

export function TaskPromptCard() {
  const locale = useLocale();
  const navigate = useNavigate();
  const { session } = useAuth();
  const { toast } = useShowcaseToast();
  const [prompt, setPrompt] = useState('');
  const [listening, setListening] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    attachments,
    assetIds,
    uploading,
    fileRef,
    openPicker,
    remove,
    onInputChange,
  } = useCloudAttachments({
    onError: (message) => {
      toast({
        variant: 'error',
        title: t(locale, 'run.uploadFailed'),
        message,
      });
    },
    onUploaded: () => {
      toast({ variant: 'success', title: t(locale, 'run.uploaded') });
    },
  });

  const name = session ? userDisplayName(session.user) : t(locale, 'home.guest');
  const busy = loading || uploading;

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || busy) return;

    setSubmitted(true);
    setLoading(true);

    timeoutRef.current = setTimeout(async () => {
      // Freeform Assistant planning: do NOT pre-bind official crews via client
      // keyword match (e.g. 「雪」→ snow-scene-short I2V). That stuck sessions on
      // the wrong modality and fought live Grill / My Crew drafting.
      // Explicit crew selection (Markets / Execute) still passes crewId.
      const title = trimmed.slice(0, 48);

      const chat = await createChatSession({
        title,
        prompt: trimmed,
        creator: name,
        assetIds,
        assetLabels: Object.fromEntries(attachments.map((a) => [a.assetId, a.name])),
        waitForPlanner: false,
      });

      navigate(chatSessionPath(chat.id), {
        state: {
          from: APP_HOME_PATH,
          assetIds,
        },
      });
      setLoading(false);
    }, PLANNING_DELAY_MS);
  }

  return (
    <section className="ref-panel ref-panel-pad app-home-prompt-card" data-testid="task-prompt-card">
      <div className="ref-profile-row">
        <UserAvatar variant="md" />
        <div>
          <p className="ref-kicker">{name}</p>
          <p className="ref-name">{t(locale, 'home.promptTitle')}</p>
        </div>
      </div>
      <form className="ref-showcase-form" onSubmit={handleSubmit}>
        <textarea
          value={prompt}
          onChange={(event) => {
            setPrompt(event.target.value);
            setSubmitted(false);
            setLoading(false);
            if (timeoutRef.current) clearTimeout(timeoutRef.current);
          }}
          placeholder={t(locale, 'home.promptPlaceholder')}
          aria-label={t(locale, 'home.promptTitle')}
          rows={3}
          disabled={busy}
        />
        <ul className="home-prompt-chips" aria-label={t(locale, 'home.examplesChips')}>
          {featuredOfficialCrewExamples().map((example) => (
            <li key={example.id}>
              <button
                type="button"
                className="ref-filter"
                data-testid={`home-prompt-chip-${example.id}`}
                disabled={busy}
                onClick={() => {
                  setPrompt(localizedExampleField(locale, example.prompt));
                  setSubmitted(false);
                  setLoading(false);
                  if (timeoutRef.current) clearTimeout(timeoutRef.current);
                }}
              >
                {localizedExampleField(locale, example.chip)}
              </button>
            </li>
          ))}
        </ul>
        {attachments.length > 0 ? (
          <ul className="mycrews-run-attachments" aria-label={t(locale, 'home.attach')}>
            {attachments.map((file) => (
              <li key={file.id}>
                <span className="truncate">{file.name}</span>
                {!busy ? (
                  <button
                    type="button"
                    className="mycrews-run-attachment-remove"
                    aria-label={t(locale, 'common.close')}
                    onClick={() => remove(file.id)}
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
              className="ref-filter"
              type="button"
              aria-label={t(locale, 'home.attach')}
              disabled={busy}
              onClick={openPicker}
            >
              {uploading ? (
                <LoaderCircle className="ref-spinning-icon" aria-hidden />
              ) : (
                <Paperclip aria-hidden />
              )}
            </button>
            <input
              ref={fileRef}
              type="file"
              className="sr-only"
              accept={CLOUD_ATTACH_ACCEPT}
              multiple
              disabled={busy}
              onChange={onInputChange}
            />
            <button
              className={listening ? 'ref-filter ref-filter-recording' : 'ref-filter'}
              type="button"
              aria-label={listening ? t(locale, 'home.voiceStop') : t(locale, 'home.voiceStart')}
              onClick={() => setListening((current) => !current)}
              disabled={busy}
            >
              <Mic aria-hidden />
            </button>
          </div>
          <button
            className="ref-white-button ref-inline"
            type="submit"
            disabled={!prompt.trim() || busy}
          >
            {loading ? (
              <>
                <LoaderCircle className="ref-spinning-icon" aria-hidden />
                {t(locale, 'chat.planning')}
              </>
            ) : (
              <>
                {t(locale, 'home.startPlanning')} <ChevronRight aria-hidden />
              </>
            )}
          </button>
        </div>
      </form>
      <AnimatePresence>
        {submitted ? (
          <motion.div
            className="ref-showcase-confirmation"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -5 }}
          >
            <CheckCircle2 aria-hidden /> {t(locale, 'home.briefReceived')}
            {loading ? (
              <p className="mt-2 flex items-center gap-2 text-sm">
                <LoaderCircle className="ref-spinning-icon h-4 w-4" aria-hidden />
                {t(locale, 'chat.planningLoading')}
              </p>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}
