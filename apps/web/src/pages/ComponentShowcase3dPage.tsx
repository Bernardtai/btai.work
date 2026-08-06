import { useState } from 'react';
import {
  Award,
  ArrowUpRight,
  BriefcaseBusiness,
  Camera,
  CheckCircle2,
  CircleUserRound,
  Crown,
  FileText,
  Gem,
  Home,
  Layers3,
  Medal,
  MessageCircle,
  Plus,
  Sparkles,
  Store,
  Trophy,
  UsersRound,
  Video,
  WandSparkles,
  Zap,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AiChatInteractiveDemo } from '../components/showcase/AiChatInteractiveDemo';
import { ClayAiTaskPromptCard } from '../components/3dtheme/ClayAiTaskPromptCard';
import { ClayAvatar, ClayUserAvatar, ClayWorkerAvatar } from '../components/3dtheme/ClayAvatar';
import { ClayButton } from '../components/3dtheme/ClayButton';
import { ClayChip } from '../components/3dtheme/ClayChip';
import { ClayLandingHero } from '../components/3dtheme/ClayLandingHero';
import { ClayMvpPrimitives } from '../components/3dtheme/ClayMvpPrimitives';
import { ClayNav } from '../components/3dtheme/ClayNav';
import { ClayPanel } from '../components/3dtheme/ClayPanel';
import { ClayProgress } from '../components/3dtheme/ClayProgress';
import { ClayToggle } from '../components/3dtheme/ClayToggle';
import {
  clayEyebrow,
  clayMuted,
  clayPanelHeader,
  clayPanelHeaderLabel,
  clayPanelHeaderTitle,
  clayPanelPad,
  claySectionTitle,
} from '../components/3dtheme/clayStyles';
import { useScopedTheme } from '../hooks/useScopedTheme';
import { useTheme } from '../hooks/useTheme';
import {
  type CatalogTask,
  type CatalogWorkerStatus,
  showcaseCatalogTasks,
} from './showcaseCatalogData';

const clayTokens = [
  { name: 'Orange primary', value: '#FF6B1A', fill: 'linear-gradient(135deg,#ff6b1a,#ff9a4d)' },
  { name: 'Deep orange', value: '#E85A0A', fill: 'linear-gradient(135deg,#e85a0a,#ff6b1a)' },
  { name: 'Honey', value: '#FFB347', fill: 'linear-gradient(135deg,#ffb347,#ffd080)' },
  { name: 'Mint', value: '#2DD4A0', fill: 'linear-gradient(135deg,#2dd4a0,#6eecc4)' },
  { name: 'Sky', value: '#5EB8FF', fill: 'linear-gradient(135deg,#5eb8ff,#9ad4ff)' },
];

function statusBadge(status: CatalogWorkerStatus | CatalogTask['status']) {
  const map: Record<string, string> = {
    running: 'bg-clay-warning/20 text-clay-warning',
    done: 'bg-clay-success/20 text-clay-success',
    failed: 'bg-clay-error/20 text-clay-error',
    waiting: 'bg-clay-blue/20 text-clay-blue',
  };
  return map[status] ?? 'bg-clay-soft text-clay-muted';
}

export function ComponentShowcase3dPage() {
  const { mode, toggleMode } = useTheme();
  const [selectedTask, setSelectedTask] = useState<CatalogTask>(showcaseCatalogTasks[0]);
  const [expandedWorker, setExpandedWorker] = useState<string | null>(null);

  useScopedTheme('3dtheme');

  const spent = selectedTask.workers.reduce(
    (sum, w) => sum + (w.status === 'done' ? w.credits ?? 0 : 0),
    0,
  );

  return (
    <main className="relative z-base mx-auto w-full max-w-6xl min-w-0 min-h-screen bg-clay-page px-4 pb-24 pt-8 text-clay-text">
      <header className="mb-8 grid gap-5 lg:grid-cols-[1fr_auto] lg:items-center">
        <div>
          <p className={clayEyebrow}>
            <span className="h-2.5 w-2.5 rounded-full bg-gradient-to-br from-clay-accent-light to-clay-accent shadow-[0_0_0_4px_rgb(255_107_26/0.2)]" />
            Orange Clay · theme catalog
          </p>
          <h1 className="mt-3 max-w-[18ch] text-4xl font-extrabold leading-none tracking-tight text-clay-text sm:text-5xl lg:text-6xl">
            Orange Clay <span className="text-clay-accent-light">design system.</span>
          </h1>
          <p className={clayMuted + ' mt-4 max-w-xl'}>
            Theme catalog for btai.work’s Orange Clay language — tokens, surfaces, avatars, and
            composed Studio blocks. Parallel to the default{' '}
            <Link to="/component" className="font-bold text-clay-accent-light underline-offset-2 hover:underline">
              /component
            </Link>{' '}
            showcase; this route is clay-only.
          </p>
          <Link
            to="/component"
            className="mt-4 inline-flex items-center gap-1 rounded-clay-pill border border-clay-line bg-clay-raised px-4 py-2 text-sm font-bold text-clay-accent-light transition hover:-translate-y-0.5"
          >
            Open default showcase
            <ArrowUpRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
        <div className="flex items-center justify-center gap-4 lg:justify-end">
          <ClayAvatar char="char01" emotion="idle" size={144} alt="" />
          <ClayToggle mode={mode} onToggle={toggleMode} />
        </div>
      </header>

      <section className="mb-10" aria-labelledby="clay-landing-title">
        <div className="mb-4">
          <p className={clayEyebrow}>
            <Home className="h-3.5 w-3.5" aria-hidden />
            Marketing surface · Plan
          </p>
          <h2 id="clay-landing-title" className="mt-2 text-2xl font-extrabold text-clay-text">
            Landing page
          </h2>
          <p className={`${clayMuted} mt-1 max-w-2xl`}>
            Plan — Hero = unauthenticated marketing entry under Orange Clay (brand + one headline +
            one line + one CTA). Auth = existing Google OAuth on{' '}
            <code className="rounded bg-clay-soft px-1.5 py-0.5 text-[0.75em] font-bold text-clay-accent">
              /login
            </code>
            ; showcase CTA links there (OAuth not inlined). Theme = clay tokens only — no purple.
          </p>
        </div>
        <ClayLandingHero />
      </section>

      <ClayMvpPrimitives />

      <section className="mb-4" aria-labelledby="clay-studio-title">
        <div className="mb-4">
          <p className={clayEyebrow}>
            <Layers3 className="h-3.5 w-3.5" aria-hidden />
            Studio composition
          </p>
          <h2 id="clay-studio-title" className="mt-2 text-2xl font-extrabold text-clay-text">
            Studio surfaces
          </h2>
          <p className={`${clayMuted} mt-1 max-w-2xl`}>
            Profile chrome, market cards, explore chips, activity, and bottom nav — composed from clay panels.
          </p>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="grid gap-4">
          <ClayPanel padded>
            <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
              <ClayUserAvatar char="char01" />
              <div className="min-w-0">
                <p className="text-xs text-clay-muted">Good afternoon!</p>
                <p className="truncate font-bold text-clay-text">Studio Creator</p>
              </div>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-clay-pill bg-gradient-to-br from-clay-accent-light to-clay-accent px-3 py-2 text-xs font-bold text-white shadow-clay-soft"
              >
                <Gem className="h-3.5 w-3.5" aria-hidden />
                12,000
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white text-clay-accent">
                  <Plus className="h-3 w-3" aria-hidden />
                </span>
              </button>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {[
                { icon: WandSparkles, label: 'Create Crew', tone: 'accent' as const },
                { icon: Plus, label: 'Join Studio', tone: 'green' as const },
                { icon: Trophy, label: 'Achievements', tone: 'yellow' as const },
              ].map((action) => (
                <button
                  key={action.label}
                  type="button"
                  className="flex min-h-28 flex-col items-center justify-center gap-2 rounded-clay-sm bg-gradient-to-br from-clay-accent-light to-clay-accent-deep p-2 text-center text-[0.65rem] font-bold text-white shadow-clay-soft"
                >
                  <action.icon className="h-6 w-6" aria-hidden />
                  {action.label}
                </button>
              ))}
            </div>
          </ClayPanel>

          <ClayPanel className="overflow-hidden">
            <div className={clayPanelHeader}>
              <p className={clayPanelHeaderLabel}>Crew market</p>
            </div>
            <div className={clayPanelPad}>
              <div className="rounded-clay-sm bg-gradient-to-br from-clay-warning to-clay-accent p-4 text-white shadow-clay-soft">
                <p className="text-lg font-extrabold leading-tight">Snow Scene Short</p>
                <p className="mt-1 text-xs text-white/80">Photo → 5s winter MP4</p>
                <ClayButton variant="secondary" className="mt-3 bg-white/20 text-white border-0">
                  Browse Crews
                </ClayButton>
              </div>
            </div>
          </ClayPanel>

          <div>
            <h2 className={claySectionTitle}>Explore</h2>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {[
                { title: 'Video', meta: '12 Crews', level: 6, tone: 'accent' as const },
                { title: 'Design', meta: '17 Crews', level: 7, tone: 'yellow' as const },
                { title: 'Writing', meta: '8 Crews', level: 9, tone: 'blue' as const },
                { title: 'Research', meta: '21 Crews', level: 8, tone: 'green' as const },
              ].map((item) => (
                <ClayChip
                  key={item.title}
                  title={item.title}
                  meta={item.meta}
                  level={item.level}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="grid gap-4">
          <ClayPanel padded className="text-center">
            <div className="relative mx-auto w-fit">
              <ClayUserAvatar variant="lg" char="char01" />
              <span
                className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-clay-surface bg-clay-accent text-white"
                aria-hidden
              >
                <Camera className="h-4 w-4" />
              </span>
            </div>
            <h2 className="mt-3 text-xl font-bold text-clay-text">Studio Creator</h2>
            <p className="text-sm font-extrabold text-clay-accent">Level 12</p>
            <ClayProgress value={72} className="mt-3" />
            <div className="mt-4 grid grid-cols-3 gap-2">
              {[
                { icon: Medal, label: 'Rank', value: '428' },
                { icon: Gem, label: 'Credits', value: '12k' },
                { icon: Layers3, label: 'Created', value: '20' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-clay-sm bg-gradient-to-br from-clay-accent-light to-clay-accent p-2 text-center text-white"
                >
                  <stat.icon className="mx-auto h-4 w-4" aria-hidden />
                  <span className="mt-1 block text-[0.55rem] uppercase">{stat.label}</span>
                  <strong className="text-xs">{stat.value}</strong>
                </div>
              ))}
            </div>
          </ClayPanel>

          <ClayPanel padded>
            <h2 className={claySectionTitle}>Badges</h2>
            <div className="mt-3 grid grid-cols-4 gap-2">
              {[Award, Trophy, Gem, Crown, Medal, Zap, Sparkles, CheckCircle2].map((Icon, i) => (
                <div
                  key={i}
                  className="flex aspect-square items-center justify-center rounded-full bg-gradient-to-br from-clay-warning to-clay-accent text-white shadow-clay-soft"
                >
                  <Icon className="h-6 w-6" aria-hidden />
                </div>
              ))}
            </div>
          </ClayPanel>
        </div>

        <div className="grid gap-4">
          <ClayPanel>
            <div className={clayPanelHeader}>
              <p className={clayPanelHeaderTitle}>
                <BriefcaseBusiness className="h-4 w-4" aria-hidden />
                Recent activity
              </p>
            </div>
            <ul className="divide-y divide-clay-line p-2">
              {[
                { icon: Video, title: 'Snow Scene Short', meta: '500 Credits · 5 min' },
                { icon: FileText, title: 'Structured PDF', meta: '1,840 Credits · done' },
                { icon: Sparkles, title: 'Portrait motion', meta: '950 Credits · done' },
              ].map((row) => (
                <li key={row.title} className="flex items-center gap-3 rounded-clay-sm p-2 hover:bg-clay-soft">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-clay-soft text-clay-accent">
                    <row.icon className="h-5 w-5" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-clay-text">{row.title}</p>
                    <p className="text-xs text-clay-muted">{row.meta}</p>
                  </div>
                </li>
              ))}
            </ul>
          </ClayPanel>

          <ClayNav
            activeIndex={0}
            items={[
              { icon: Home, label: 'Home' },
              { icon: Store, label: 'Markets' },
              { icon: UsersRound, label: 'Crews' },
              { icon: CircleUserRound, label: 'Profile' },
            ]}
          />
        </div>
      </div>

      <section className="mt-10" aria-labelledby="clay-ai-title">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className={clayEyebrow}>
              <MessageCircle className="h-3.5 w-3.5" aria-hidden />
              Clay · AI collaboration
            </p>
            <h2 id="clay-ai-title" className="text-2xl font-extrabold text-clay-text">
              AI Chat building block
            </h2>
            <p className={clayMuted}>
              Orange Clay skin for guided chat: refine the brief, review a Crew plan, Start the run.
            </p>
          </div>
          <span className="text-xs font-bold text-clay-muted">Chat → Choose → Crew → Start</span>
        </div>
        <div className="grid gap-4 lg:grid-cols-2 items-start">
          <ClayAiTaskPromptCard />
          <AiChatInteractiveDemo skin="clay" />
        </div>
      </section>

      <section className="mt-10" aria-labelledby="clay-workflow-title">
        <div className="mb-4">
          <p className={clayEyebrow}>
            <BriefcaseBusiness className="h-3.5 w-3.5" aria-hidden />
            Clay · interactive workflow
          </p>
          <h2 id="clay-workflow-title" className="text-2xl font-extrabold text-clay-text">
            Tasks to Worker results
          </h2>
          <p className={`${clayMuted} mt-1`}>
            Task list + Worker timeline in clay panels — a theme building block for execution UX.
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <ClayPanel>
            <div className="border-b border-clay-line p-4">
              <h3 className="font-bold text-clay-text">My Tasks</h3>
            </div>
            <ul className="p-2">
              {showcaseCatalogTasks.map((task) => {
                const Icon = task.icon;
                const selected = task.id === selectedTask.id;
                return (
                  <li key={task.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedTask(task)}
                      className={`flex w-full items-center gap-3 rounded-clay-sm p-3 text-left transition ${
                        selected
                          ? 'border border-clay-accent/40 bg-clay-accent/10 shadow-clay-soft'
                          : 'hover:bg-clay-soft'
                      }`}
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-clay-soft text-clay-accent">
                        <Icon className="h-5 w-5" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-clay-text">{task.title}</p>
                        <p className="text-xs text-clay-muted">{task.crew} · {task.updated}</p>
                      </div>
                      <span className={`rounded-clay-pill px-2 py-0.5 text-[0.6rem] font-bold ${statusBadge(task.status)}`}>
                        {task.status}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </ClayPanel>

          <ClayPanel>
            <div className="flex items-start justify-between gap-3 border-b border-clay-line p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-clay-accent-light to-clay-accent text-white">
                  <selectedTask.icon className="h-5 w-5" aria-hidden />
                </span>
                <div>
                  <p className="text-[0.62rem] font-bold uppercase text-clay-accent">{selectedTask.crew}</p>
                  <h3 className="font-bold text-clay-text">{selectedTask.title}</h3>
                </div>
              </div>
              <span className={`rounded-clay-pill px-2 py-1 text-xs font-bold ${statusBadge(selectedTask.status)}`}>
                {selectedTask.status}
              </span>
            </div>
            <div className="p-4">
              <p className="text-sm text-clay-muted">{selectedTask.summary}</p>
              <ClayProgress value={selectedTask.progress} className="mt-3" />
              <p className="mt-2 text-xs text-clay-muted">
                Spent: {spent.toLocaleString()} Credits · {selectedTask.workers.length} Workers
              </p>
            </div>
            <ul className="space-y-2 p-4 pt-0">
              {selectedTask.workers.map((worker, index) => {
                const expanded = expandedWorker === worker.id;
                return (
                  <li key={worker.id}>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedWorker(expanded ? null : worker.id)
                      }
                      className={`flex w-full items-center gap-3 rounded-clay-sm border p-3 text-left ${
                        expanded ? 'border-clay-accent/40 bg-clay-accent/8' : 'border-clay-line hover:bg-clay-soft'
                      }`}
                    >
                      <ClayWorkerAvatar seed={worker.id} alt={worker.name} status={worker.status} size={44} />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-clay-text">{worker.name} · {worker.role}</p>
                        <p className="line-clamp-2 text-[0.62rem] text-clay-muted">{worker.description}</p>
                      </div>
                      <span className="rounded-clay-pill bg-clay-soft px-2 py-1 text-[0.6rem] font-bold text-clay-muted">
                        Step {index + 1}
                      </span>
                    </button>
                    {expanded ? (
                      <p className="mx-3 mb-2 rounded-clay-sm border border-dashed border-clay-accent/30 bg-clay-soft p-3 text-[0.62rem] text-clay-muted">
                        {worker.result}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <div className="border-t border-clay-line p-4">
              <ClayButton disabled={selectedTask.status !== 'done'}>
                Download artifact
              </ClayButton>
            </div>
          </ClayPanel>
        </div>
      </section>

      <ClayPanel padded className="mt-10">
        <p className={clayEyebrow}>
          <Zap className="h-3.5 w-3.5" aria-hidden />
          Theme foundations
        </p>
        <h2 className="mt-2 text-2xl font-extrabold text-clay-text">Orange Clay tokens</h2>
        <p className={`${clayMuted} mt-1`}>
          Accent gradients that define this theme — orange primary, honey, mint, sky.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {clayTokens.map((token) => (
            <div key={token.name} className="flex items-center gap-3 rounded-clay-sm border border-clay-line p-3">
              <span
                className="h-10 w-10 shrink-0 rounded-xl shadow-clay-soft"
                style={{ background: token.fill }}
                aria-hidden
              />
              <div>
                <strong className="text-sm text-clay-text">{token.name}</strong>
                <p className="text-xs text-clay-muted">{token.value}</p>
              </div>
            </div>
          ))}
        </div>
      </ClayPanel>
    </main>
  );
}
