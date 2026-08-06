import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Bot,
  Download,
  Mic,
  MoreHorizontal,
  Paperclip,
  RotateCcw,
  Send,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  SHOWCASE_AI_SEED,
  ShowcaseUserAvatar,
} from '../avatars/MiniavsAvatar';
import { ClayUserAvatar, CLAY_AI_SEED } from '../3dtheme/ClayAvatar';
import { aiChatSkin, type ChatSkin } from '../3dtheme/clayChatSkin';
import { cn } from '../../lib/utils';
import { ChatChoiceButtons, type ChatChoice } from './ChatChoiceButtons';
import {
  ChatWorkerSequence,
  type ChatWorkerSequenceMode,
  type ChatWorkerStep,
} from './ChatWorkerSequence';
import { ShowcaseConfetti } from './ShowcaseConfetti';

const DEMO_VIDEO_URL = '/showcase/winter-campaign-demo.mp4';

const STYLE_CHOICES: ChatChoice[] = [
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'fancy', label: 'Fancy' },
  { id: 'playful', label: 'Playful' },
  { id: 'editorial', label: 'Editorial' },
];

const DURATION_CHOICES: ChatChoice[] = [
  { id: '5s', label: '5 seconds' },
  { id: '8s', label: '8 seconds' },
  { id: '10s', label: '10 seconds' },
];

const INITIAL_WORKERS: ChatWorkerStep[] = [
  {
    id: 'winter-vision',
    name: 'Ms Look',
    role: 'Vision inspector',
    description:
      'Analyze the uploaded portrait photograph before any generation. Identify subject type (person / group / environment), face landmarks and expression, clothing silhouette, background depth layers, key light direction and color temperature, whether snow or winter cues already exist, and safe crop / motion zones that preserve identity. Output a structured scene brief the next Workers can follow—do not invent objects absent from the image.',
    status: 'waiting',
    credits: 90,
  },
  {
    id: 'winter-frame',
    name: 'Ms Frame',
    role: 'End-scene designer',
    description:
      'Using the vision brief and source portrait, generate a matching winter end-frame still. Keep the subject identity, pose, wardrobe, and camera angle unchanged. Add coherent snowfall depth, cool winter atmosphere, and soft rim light that matches the source lighting. Output a single end-scene image suitable as the last frame for image-to-video.',
    status: 'waiting',
    credits: 120,
  },
  {
    id: 'winter-animator',
    name: 'Ms Snow',
    role: 'Animator (I2V)',
    description:
      'Animate from the source portrait (first frame) to the winter end-scene (last frame). Produce a short clip with natural falling snow that has depth, drift, and size variation—not a flat overlay. Keep facial identity stable; allow only subtle human reaction (slight head turn, breath, smile). Smooth cinematic motion, no morphing, no text or watermarks. Duration follows the user-selected clip length.',
    status: 'waiting',
    credits: 260,
  },
  {
    id: 'winter-mux',
    name: 'Mr Mux',
    role: 'Video processor',
    description:
      'Take the silent I2V MP4, strip residual model audio if present, mux the studio winter BGM bed at a balanced level, normalize loudness, and export the final campaign-ready MP4 artifact for preview and download.',
    status: 'waiting',
    credits: 30,
  },
];

const ESTIMATED_CREDITS = INITIAL_WORKERS.reduce(
  (sum, worker) => sum + (worker.credits ?? 0),
  0,
);

const STEP_DURATIONS = [900, 1100, 1400, 900];
const STEP_DURATIONS_REDUCED = [200, 250, 300, 200];

type DemoPhase =
  | 'style-question'
  | 'duration-question'
  | 'crew-ready'
  | 'processing'
  | 'complete';

type BaseMessage = {
  id: string;
  time: string;
};

type UserMessage = BaseMessage & {
  kind: 'user';
  text: string;
};

type AiTextMessage = BaseMessage & {
  kind: 'ai-text';
  text: string;
};

type AiChoicesMessage = BaseMessage & {
  kind: 'ai-choices';
  text: string;
  choices: ChatChoice[];
  choicePhase: 'style' | 'duration';
};

type AiCrewMessage = BaseMessage & {
  kind: 'ai-crew';
  text: string;
  estimatedCredits: number;
};

type AiResultMessage = BaseMessage & {
  kind: 'ai-result';
  style: string;
  duration: string;
};

type DemoMessage =
  | UserMessage
  | AiTextMessage
  | AiChoicesMessage
  | AiCrewMessage
  | AiResultMessage;

const hoverLift = {
  y: -6,
  scale: 1.015,
  transition: { type: 'spring' as const, stiffness: 380, damping: 24 },
};

const clayMessageMotion = {
  initial: { opacity: 0, y: 16, scale: 0.96, x: -4 },
  animate: { opacity: 1, y: 0, scale: 1, x: 0 },
  transition: { type: 'spring' as const, stiffness: 360, damping: 22 },
};

const clayUserMessageMotion = {
  initial: { opacity: 0, y: 14, scale: 0.96, x: 6 },
  animate: { opacity: 1, y: 0, scale: 1, x: 0 },
  transition: { type: 'spring' as const, stiffness: 360, damping: 22 },
};

const defaultMessageMotion = {
  initial: { opacity: 0, y: 12, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
};

function messageMotionProps(skin: ChatSkin, side: 'ai' | 'user' = 'ai') {
  if (skin !== 'clay') return defaultMessageMotion;
  return side === 'user' ? clayUserMessageMotion : clayMessageMotion;
}

function MessageName({
  label,
  time,
  skin,
  className,
}: {
  label: string;
  time: string;
  skin: ChatSkin;
  className?: string;
}) {
  const c = aiChatSkin(skin);
  return (
    <span className={cn(c.messageName, className)}>
      {label}
      <small className={c.messageTime || undefined}>{time}</small>
    </span>
  );
}

function formatTime() {
  return new Intl.DateTimeFormat('en', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());
}

function createInitialMessages(): DemoMessage[] {
  return [
    {
      id: 'user-initial',
      kind: 'user',
      text: 'Create a short winter campaign video from my portrait.',
      time: formatTime(),
    },
  ];
}

function cloneWorkers(): ChatWorkerStep[] {
  return INITIAL_WORKERS.map((worker) => ({ ...worker, status: 'waiting' as const }));
}

function sequenceModeForPhase(phase: DemoPhase): ChatWorkerSequenceMode {
  if (phase === 'processing') return 'running';
  if (phase === 'complete') return 'done';
  return 'plan';
}

function ChatTypingIndicator({ skin = 'showcase' }: { skin?: ChatSkin }) {
  const c = aiChatSkin(skin);

  return (
    <motion.article
      className={skin === 'clay' ? c.messageAi : 'ref-chat-message ref-chat-message-ai'}
      initial={skin === 'clay' ? { opacity: 0, y: 10, scale: 0.96 } : { opacity: 0, y: 8 }}
      animate={skin === 'clay' ? { opacity: 1, y: 0, scale: 1 } : { opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={skin === 'clay' ? { type: 'spring', stiffness: 380, damping: 22 } : undefined}
    >
      {skin === 'clay' ? (
        <ClayUserAvatar variant="chat" alt="Studio AI" seed={CLAY_AI_SEED} char="char02" emotion="think" />
      ) : (
        <ShowcaseUserAvatar variant="chat" alt="Studio AI" seed={SHOWCASE_AI_SEED} />
      )}
      <div className={c.messageBody}>
        <span className={c.messageName}>Studio AI</span>
        {skin === 'clay' ? (
          <div className={c.typing} aria-label="Studio AI is typing">
            <span className={c.typingDot} />
            <span className={c.typingDot} />
            <span className={c.typingDot} />
          </div>
        ) : (
          <div className={c.typing} aria-label="Studio AI is typing">
            <span />
            <span />
            <span />
          </div>
        )}
      </div>
    </motion.article>
  );
}

function AiChatAvatar({ skin }: { skin: ChatSkin }) {
  if (skin === 'clay') {
    return (
      <ClayUserAvatar variant="chat" alt="Studio AI" seed={CLAY_AI_SEED} char="char02" emotion="think" />
    );
  }

  return <ShowcaseUserAvatar variant="chat" alt="Studio AI" seed={SHOWCASE_AI_SEED} />;
}

export function AiChatInteractiveDemo({ skin = 'showcase' }: { skin?: ChatSkin }) {
  const reducedMotion = useReducedMotion();
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const timersRef = useRef<number[]>([]);
  const runIdRef = useRef(0);
  const selectedStyleRef = useRef('');
  const selectedDurationRef = useRef('');

  const [messages, setMessages] = useState<DemoMessage[]>(createInitialMessages);
  const [phase, setPhase] = useState<DemoPhase>('style-question');
  const [typing, setTyping] = useState(true);
  const [choicesLocked, setChoicesLocked] = useState(false);
  const [workers, setWorkers] = useState<ChatWorkerStep[]>(cloneWorkers);
  const [showConfetti, setShowConfetti] = useState(false);
  const [draft, setDraft] = useState('');
  const [listening, setListening] = useState(false);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((timer) => window.clearTimeout(timer));
    timersRef.current = [];
  }, []);

  const schedule = useCallback((callback: () => void, delay: number) => {
    const timer = window.setTimeout(callback, delay);
    timersRef.current.push(timer);
    return timer;
  }, []);

  const scrollToBottom = useCallback(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    container.scrollTo({
      top: container.scrollHeight,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  }, [reducedMotion]);

  const pushMessage = useCallback((message: DemoMessage) => {
    setMessages((current) => [...current, message]);
  }, []);

  const revealAiMessage = useCallback((message: DemoMessage, delay = 650) => {
    const typingDelay = reducedMotion ? 120 : delay;
    setTyping(true);
    schedule(() => {
      setTyping(false);
      pushMessage(message);
    }, typingDelay);
  }, [pushMessage, reducedMotion, schedule]);

  const startStyleQuestion = useCallback(() => {
    revealAiMessage({
      id: 'ai-style',
      kind: 'ai-choices',
      text: 'What style should this winter clip feel like?',
      choices: STYLE_CHOICES,
      choicePhase: 'style',
      time: formatTime(),
    });
  }, [revealAiMessage]);

  const runWorkerSequence = useCallback((runId: number, style: string, duration: string) => {
    const durations = reducedMotion ? STEP_DURATIONS_REDUCED : STEP_DURATIONS;
    let accumulated = 0;

    INITIAL_WORKERS.forEach((_worker, index) => {
      accumulated += index === 0 ? 0 : durations[index - 1] ?? 900;

      schedule(() => {
        if (runIdRef.current !== runId) return;
        setWorkers((current) =>
          current.map((step, stepIndex) => {
            if (stepIndex < index) return { ...step, status: 'done' };
            if (stepIndex === index) return { ...step, status: 'running' };
            return { ...step, status: 'waiting' };
          }),
        );
      }, accumulated);

      schedule(() => {
        if (runIdRef.current !== runId) return;
        setWorkers((current) =>
          current.map((step, stepIndex) =>
            stepIndex <= index ? { ...step, status: 'done' } : step,
          ),
        );
      }, accumulated + (durations[index] ?? 900));
    });

    const totalDuration = durations.reduce((sum, value) => sum + value, 0);
    schedule(() => {
      if (runIdRef.current !== runId) return;
      setPhase('complete');
      if (!reducedMotion) setShowConfetti(true);
      pushMessage({
        id: 'ai-result',
        kind: 'ai-result',
        style,
        duration,
        time: formatTime(),
      });
    }, totalDuration + (reducedMotion ? 120 : 320));
  }, [pushMessage, reducedMotion, schedule]);

  useEffect(() => {
    runIdRef.current += 1;
    const runId = runIdRef.current;
    schedule(() => {
      if (runIdRef.current !== runId) return;
      startStyleQuestion();
    }, reducedMotion ? 180 : 520);

    return () => {
      runIdRef.current += 1;
      clearTimers();
    };
  }, [clearTimers, reducedMotion, schedule, startStyleQuestion]);

  useEffect(() => {
    scrollToBottom();
  }, [messages.length, typing, phase, scrollToBottom]);

  function handleStyleSelect(choice: ChatChoice) {
    if (phase !== 'style-question' || choicesLocked) return;
    setChoicesLocked(true);
    selectedStyleRef.current = choice.label;
    pushMessage({
      id: `user-style-${choice.id}`,
      kind: 'user',
      text: choice.label,
      time: formatTime(),
    });

    schedule(() => {
      setPhase('duration-question');
      setChoicesLocked(false);
      revealAiMessage({
        id: 'ai-duration',
        kind: 'ai-choices',
        text: 'How long should the final clip be?',
        choices: DURATION_CHOICES,
        choicePhase: 'duration',
        time: formatTime(),
      });
    }, reducedMotion ? 160 : 380);
  }

  function handleDurationSelect(choice: ChatChoice) {
    if (phase !== 'duration-question' || choicesLocked) return;
    setChoicesLocked(true);
    selectedDurationRef.current = choice.label;
    pushMessage({
      id: `user-duration-${choice.id}`,
      kind: 'user',
      text: choice.label,
      time: formatTime(),
    });

    schedule(() => {
      setPhase('crew-ready');
      setWorkers(cloneWorkers());
      revealAiMessage({
        id: 'ai-crew',
        kind: 'ai-crew',
        text: `Got it — here is your Winter Campaign Crew… Estimated ${ESTIMATED_CREDITS.toLocaleString()} Credits.`,
        estimatedCredits: ESTIMATED_CREDITS,
        time: formatTime(),
      }, reducedMotion ? 180 : 520);
    }, reducedMotion ? 160 : 380);
  }

  function handleStartCrew() {
    if (phase !== 'crew-ready') return;
    setPhase('processing');
    setWorkers(cloneWorkers());
    const runId = runIdRef.current;
    runWorkerSequence(runId, selectedStyleRef.current, selectedDurationRef.current);
  }

  function handleEditCrew() {
    // Showcase-only: Edit has no default action yet.
  }

  function handleReplay() {
    clearTimers();
    runIdRef.current += 1;
    setMessages(createInitialMessages());
    setPhase('style-question');
    setTyping(true);
    setChoicesLocked(false);
    setWorkers(cloneWorkers());
    setShowConfetti(false);
    setDraft('');
    selectedStyleRef.current = '';
    selectedDurationRef.current = '';

    schedule(() => {
      startStyleQuestion();
    }, reducedMotion ? 180 : 520);
  }

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;

    pushMessage({
      id: `user-free-${Date.now()}`,
      kind: 'user',
      text,
      time: formatTime(),
    });
    setDraft('');

    const hint =
      phase === 'complete'
        ? 'Tap Replay demo to run the guided flow again.'
        : phase === 'crew-ready'
          ? 'Review the Crew prompts, then tap Start when ready.'
          : 'Use the choices above to continue this demo.';

    revealAiMessage({
      id: `ai-free-${Date.now()}`,
      kind: 'ai-text',
      text: hint,
      time: formatTime(),
    }, reducedMotion ? 120 : 420);
  }

  const composerLocked = phase !== 'complete';
  const composerPlaceholder =
    phase === 'complete'
      ? 'Replay the demo or send a note…'
      : phase === 'crew-ready'
        ? 'Review the Crew, then tap Start…'
        : phase === 'processing'
          ? 'Crew is running…'
          : 'Pick a choice above…';

  const crewMode = sequenceModeForPhase(phase);
  const c = aiChatSkin(skin);

  return (
    <motion.section
      className={c.panel}
      aria-labelledby="ai-chat-title"
      whileHover={hoverLift}
    >
      <header className={c.header}>
        <div className={c.heading}>
          <span className={c.icon} aria-hidden>
            <Bot />
          </span>
          <div>
            <p className={c.kicker}>Online · planning assistant</p>
            <h2 id="ai-chat-title" className={c.title}>Studio AI</h2>
          </div>
        </div>
        <motion.button
          className={c.iconBtn}
          type="button"
          aria-label="More chat options"
          whileHover={{ x: 3, scale: 1.08 }}
          whileTap={{ scale: 0.92 }}
        >
          <MoreHorizontal aria-hidden />
        </motion.button>
      </header>

      <div className={c.messages} aria-live="polite" ref={messagesContainerRef}>
        <AnimatePresence initial={false}>
          {messages.map((message) => {
            if (message.kind === 'user') {
              return (
                <motion.article
                  key={message.id}
                  className={c.messageUser}
                  {...messageMotionProps(skin, 'user')}
                >
                  <div>
                    <MessageName
                      label="Studio Creator"
                      time={message.time}
                      skin={skin}
                      className={skin === 'clay' ? 'justify-end text-clay-text' : undefined}
                    />
                    <p className={c.messageText}>{message.text}</p>
                  </div>
                </motion.article>
              );
            }

            if (message.kind === 'ai-text') {
              return (
                <motion.article
                  key={message.id}
                  className={c.messageAi}
                  {...messageMotionProps(skin)}
                >
                  <AiChatAvatar skin={skin} />
                  <div className={c.messageBody}>
                    <MessageName label="Studio AI" time={message.time} skin={skin} />
                    <p className={c.messageText}>{message.text}</p>
                  </div>
                </motion.article>
              );
            }

            if (message.kind === 'ai-choices') {
              const isActiveChoice =
                (message.choicePhase === 'style' && phase === 'style-question')
                || (message.choicePhase === 'duration' && phase === 'duration-question');

              return (
                <motion.article
                  key={message.id}
                  className={c.messageAi}
                  {...messageMotionProps(skin)}
                >
                  <AiChatAvatar skin={skin} />
                  <div className={c.messageBody}>
                    <MessageName label="Studio AI" time={message.time} skin={skin} />
                    <p className={c.messageText}>{message.text}</p>
                    {isActiveChoice ? (
                      <ChatChoiceButtons
                        choices={message.choices}
                        disabled={choicesLocked || !isActiveChoice}
                        skin={skin}
                        onSelect={
                          message.choicePhase === 'style'
                            ? handleStyleSelect
                            : handleDurationSelect
                        }
                      />
                    ) : null}
                  </div>
                </motion.article>
              );
            }

            if (message.kind === 'ai-crew') {
              return (
                <motion.article
                  key={message.id}
                  className={c.messageAiWide}
                  {...messageMotionProps(skin)}
                >
                  <AiChatAvatar skin={skin} />
                  <div className={c.messageBody}>
                    <MessageName label="Studio AI" time={message.time} skin={skin} />
                    <p className={c.messageText}>{message.text}</p>
                    <ChatWorkerSequence
                      workers={workers}
                      mode={crewMode}
                      estimatedCredits={message.estimatedCredits}
                      showActions={phase === 'crew-ready'}
                      startDisabled={false}
                      skin={skin}
                      onEdit={handleEditCrew}
                      onStart={handleStartCrew}
                    />
                  </div>
                </motion.article>
              );
            }

            return (
              <motion.article
                key={message.id}
                className={c.messageAiWide}
                {...messageMotionProps(skin)}
              >
                <AiChatAvatar skin={skin} />
                <div className={c.resultWrap}>
                  <MessageName label="Studio AI" time={message.time} skin={skin} />
                  <motion.div
                    className={c.resultCard}
                    initial={{ opacity: 0, scale: 0.96, y: 10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={{ type: 'spring', stiffness: skin === 'clay' ? 380 : 320, damping: 22 }}
                  >
                    <ShowcaseConfetti active={showConfetti} onComplete={() => setShowConfetti(false)} />
                    <div>
                      <p className={c.resultKicker}>Crew result</p>
                      <h3 className={c.resultTitle}>Your winter campaign clip is ready</h3>
                      <span className={c.resultMeta}>
                        {message.style} style · {message.duration} · Snow Scene Short Crew
                      </span>
                    </div>
                    <video
                      className={c.resultVideo}
                      src={DEMO_VIDEO_URL}
                      muted
                      loop
                      playsInline
                      autoPlay
                      aria-label="Winter campaign video preview"
                    />
                    <div className={c.resultActions}>
                      <motion.a
                        className={c.primaryBtn}
                        href={DEMO_VIDEO_URL}
                        download="winter-campaign-demo.mp4"
                        whileHover={{ scale: 1.06 }}
                        whileTap={{ scale: 0.95 }}
                      >
                        <Download aria-hidden /> Download video
                      </motion.a>
                      <motion.button
                        className={c.secondaryBtn}
                        type="button"
                        onClick={handleReplay}
                        whileHover={{ scale: 1.04 }}
                        whileTap={{ scale: 0.96 }}
                      >
                        <RotateCcw aria-hidden /> Replay demo
                      </motion.button>
                    </div>
                  </motion.div>
                </div>
              </motion.article>
            );
          })}
        </AnimatePresence>

        <AnimatePresence>
          {typing ? <ChatTypingIndicator key="typing" skin={skin} /> : null}
        </AnimatePresence>
      </div>

      <form className={c.composer} onSubmit={sendMessage}>
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={composerPlaceholder}
          aria-label="Message Studio AI"
          rows={2}
          readOnly={composerLocked}
          className={c.composerTextarea || undefined}
          onKeyDown={(event) => {
            if (composerLocked) {
              event.preventDefault();
              return;
            }
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <div className={c.tools}>
          <button className={c.iconBtn} type="button" aria-label="Attach a file" disabled={composerLocked}>
            <Paperclip aria-hidden />
          </button>
          <button
            className={listening ? c.iconBtnRecording : c.iconBtn}
            type="button"
            aria-label={listening ? 'Stop voice input' : 'Start voice input'}
            disabled={composerLocked}
            onClick={() => setListening((current) => !current)}
          >
            <Mic aria-hidden />
          </button>
          {phase === 'complete' ? (
            <motion.button
              className={c.replayBtn}
              type="button"
              onClick={handleReplay}
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.95 }}
            >
              <RotateCcw aria-hidden /> Replay
            </motion.button>
          ) : null}
          <motion.button
            className={c.sendBtn}
            type="submit"
            disabled={composerLocked || !draft.trim()}
            aria-label="Send message"
            whileHover={!composerLocked && draft.trim() ? { scale: 1.12 } : undefined}
            whileTap={!composerLocked && draft.trim() ? { scale: 0.9 } : undefined}
          >
            <Send aria-hidden />
          </motion.button>
        </div>
      </form>
    </motion.section>
  );
}
