import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SectionHeader } from '../patterns/SectionHeader';
import { HighContrastCard } from '../cards/HighContrastCard';
import { PixelButton } from '../buttons/PixelButton';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { APP_HOME_PATH, APP_MARKETS_PATH, chatSessionPath } from '../../lib/routes';
import {
  OFFICIAL_CREW_EXAMPLES,
  localizedExampleField,
  type OfficialCrewExample,
  type OfficialCrewVerify,
} from '../../lib/officialCrewExamples';
import { createChatSession } from '../chat/chatSessions';
import { useAuth } from '../../hooks/useAuth';
import { userDisplayName } from '../../lib/userDisplay';
import { useShowcaseToast } from '../showcase/ShowcaseToast';

function statusKey(verify: OfficialCrewVerify): string {
  if (verify === 'needs_upload') return 'home.examplesStatusUpload';
  if (verify === 'local') return 'home.examplesStatusLocal';
  return 'home.examplesStatusReady';
}

function kindKey(kind: OfficialCrewExample['kind']): string {
  return `home.examplesKind.${kind}`;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Studio reference gallery: 12 official Crews with reusable example prompts.
 * Consumer-safe — no model or provider names.
 */
export function OfficialCrewReference() {
  const locale = useLocale();
  const navigate = useNavigate();
  const { session } = useAuth();
  const { toast } = useShowcaseToast();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const name = session ? userDisplayName(session.user) : t(locale, 'home.guest');

  async function usePrompt(example: OfficialCrewExample) {
    const prompt = localizedExampleField(locale, example.prompt);
    const chat = await createChatSession({
      title: localizedExampleField(locale, example.chip).slice(0, 48),
      prompt,
      creator: name,
      waitForPlanner: false,
    });
    navigate(chatSessionPath(chat.id), { state: { from: APP_HOME_PATH } });
  }

  return (
    <section className="home-crew-ref" data-testid="home-crew-reference">
      <SectionHeader
        title={t(locale, 'home.examplesTitle')}
        action={{ label: t(locale, 'home.showcaseSeeAll'), href: APP_MARKETS_PATH }}
      />
      <p className="home-crew-ref-lead ref-type-muted">{t(locale, 'home.examplesSubtitle')}</p>
      <div className="home-crew-ref-grid">
        {OFFICIAL_CREW_EXAMPLES.map((example) => {
          const title = localizedExampleField(locale, example.title);
          const prompt = localizedExampleField(locale, example.prompt);
          const copied = copiedId === example.id;
          return (
            <HighContrastCard
              key={example.id}
              padding="md"
              className="home-crew-ref-card"
              data-testid={`home-crew-ref-${example.id}`}
            >
              <div className="home-crew-ref-meta">
                <span className="ref-kicker">{t(locale, kindKey(example.kind))}</span>
                <span
                  className="home-crew-ref-status"
                  data-verify={example.verify}
                >
                  {t(locale, statusKey(example.verify))}
                </span>
              </div>
              <h3 className="home-crew-ref-title">{title}</h3>
              <p className="home-crew-ref-blurb">{localizedExampleField(locale, example.blurb)}</p>
              <blockquote className="home-crew-ref-prompt">
                <p>{prompt}</p>
              </blockquote>
              <div className="home-crew-ref-actions">
                <PixelButton
                  variant="ghost"
                  data-testid={`home-crew-ref-copy-${example.id}`}
                  onClick={() => {
                    void copyText(prompt).then((ok) => {
                      if (ok) {
                        setCopiedId(example.id);
                        toast({ variant: 'success', title: t(locale, 'home.examplesCopied') });
                      }
                    });
                  }}
                >
                  {copied ? t(locale, 'home.examplesCopied') : t(locale, 'home.examplesCopy')}
                </PixelButton>
                <PixelButton
                  variant="primary"
                  data-testid={`home-crew-ref-use-${example.id}`}
                  onClick={() => {
                    void usePrompt(example);
                  }}
                >
                  {t(locale, 'home.examplesUse')}
                </PixelButton>
              </div>
            </HighContrastCard>
          );
        })}
      </div>
    </section>
  );
}
