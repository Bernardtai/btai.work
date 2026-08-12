import { useState } from 'react';
import { api } from '../../lib/api';
import { t } from '../../i18n';
import type { Locale } from '../../i18n';

type Sentiment = 'positive' | 'negative' | 'neutral';

const NEGATIVE_TAG_KEYS = [
  'wrongDeliverable',
  'badResult',
  'tooSlow',
  'geoBlocked',
  'creditsIssue',
  'flowBroken',
] as const;
const NEGATIVE_TAG_VALUES = [
  'wrong_deliverable',
  'bad_result',
  'too_slow',
  'geo_blocked',
  'credits_issue',
  'flow_broken',
] as const;

interface Props {
  locale: Locale;
  scope: 'task' | 'chat' | 'crew';
  scopeId: string;
  source?: 'inline' | 'task_result';
}

/**
 * Inline result feedback (P0-C): 👍 / 👎 + closed-set negative tags + optional
 * comment. Fires once per scope_id; emits straight to /v1/feedback which the
 * production loop reads to find where the flow breaks.
 */
export function FeedbackWidget({ locale, scope, scopeId, source = 'task_result' }: Props) {
  const [sentiment, setSentiment] = useState<Sentiment | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <div className="feedback-widget feedback-widget--done">
        <span role="img" aria-hidden>
          🙏
        </span>{' '}
        {t(locale, 'feedback.thanks')}
      </div>
    );
  }

  const submit = async (s: Sentiment) => {
    setSentiment(s);
    if (s !== 'negative') {
      // Positive / neutral: fire immediately, no tag/comment expansion.
      setSubmitting(true);
      try {
        await api.submitFeedback({
          scope,
          scope_id: scopeId,
          sentiment: s,
          source,
        });
        setDone(true);
      } finally {
        setSubmitting(false);
      }
      return;
    }
    // Negative: wait for user to pick tags / comment first.
  };

  const submitNegative = async () => {
    setSubmitting(true);
    try {
      await api.submitFeedback({
        scope,
        scope_id: scopeId,
        sentiment: 'negative',
        tags,
        comment: comment.trim() || undefined,
      });
      setDone(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="feedback-widget">
      <span className="feedback-title">{t(locale, 'feedback.title')}</span>
      <div className="feedback-row">
        <button
          type="button"
          className={`feedback-btn ${sentiment === 'positive' ? 'is-active' : ''}`}
          onClick={() => void submit('positive')}
          disabled={submitting}
        >
          👍 {t(locale, 'feedback.helpful')}
        </button>
        <button
          type="button"
          className={`feedback-btn ${sentiment === 'negative' ? 'is-active' : ''}`}
          onClick={() => void submit('negative')}
          disabled={submitting}
        >
          👎 {t(locale, 'feedback.notUseful')}
        </button>
      </div>

      {sentiment === 'negative' ? (
        <div className="feedback-expand">
          <div className="feedback-tags">
            {NEGATIVE_TAG_KEYS.map((key, i) => (
              <button
                type="button"
                key={key}
                className={`feedback-tag ${tags.includes(NEGATIVE_TAG_VALUES[i]!) ? 'is-active' : ''}`}
                onClick={() =>
                  setTags((prev) =>
                    prev.includes(NEGATIVE_TAG_VALUES[i]!)
                      ? prev.filter((v) => v !== NEGATIVE_TAG_VALUES[i]!)
                      : [...prev, NEGATIVE_TAG_VALUES[i]!],
                  )
                }
              >
                {t(locale, `feedback.${key}`)}
              </button>
            ))}
          </div>
          <textarea
            className="feedback-comment"
            placeholder={t(locale, 'feedback.commentPlaceholder')}
            value={comment}
            maxLength={2000}
            onChange={(e) => setComment(e.target.value)}
          />
          <button
            type="button"
            className="feedback-submit"
            onClick={() => void submitNegative()}
            disabled={submitting}
          >
            {t(locale, 'feedback.submit')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
