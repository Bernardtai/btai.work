import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  Award,
  ArrowUpRight,
  BarChart3,
  BadgeCheck,
  Bot,
  BriefcaseBusiness,
  Camera,
  CheckCircle2,
  ChevronRight,
  CircleUserRound,
  Clock3,
  Crown,
  Download,
  Eye,
  FileText,
  Gem,
  Home,
  Image,
  Layers3,
  ListChecks,
  LoaderCircle,
  Medal,
  MessageCircle,
  Mic,
  Moon,
  Paperclip,
  Palette,
  PenTool,
  Plus,
  Store,
  Sparkles,
  Star,
  Sun,
  Trophy,
  UsersRound,
  Video,
  WandSparkles,
  XCircle,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Link } from 'react-router-dom';
import {
  ShowcaseUserAvatar,
  ShowcaseWorkerAvatar,
} from '../components/avatars/MiniavsAvatar';
import { ShowcaseSequenceChipButton } from '../components/avatars/ShowcaseSequenceChipButton';
import { AiChatInteractiveDemo } from '../components/showcase/AiChatInteractiveDemo';
import { MvpPrimitivesSection } from '../components/showcase/MvpPrimitivesSection';
import { ShowcaseBackButton } from '../components/showcase/ShowcaseBackButton';
import { ShowcaseLandingHero } from '../components/showcase/ShowcaseLandingHero';
import { useTheme } from '../hooks/useTheme';

const quickActions = [
  { icon: WandSparkles, label: 'Create Crew', color: 'purple' },
  { icon: Plus, label: 'Join Studio', color: 'green' },
  { icon: Trophy, label: 'Achievements', color: 'orange' },
] as const;

const classes = [
  { title: 'Video', meta: '12 Crews', level: '6', color: 'purple' },
  { title: 'Design', meta: '17 Crews', level: '7', color: 'yellow' },
  { title: 'Writing', meta: '8 Crews', level: '9', color: 'blue' },
  { title: 'Research', meta: '21 Crews', level: '8', color: 'green' },
] as const;

const stats = [
  { icon: Medal, label: 'Rank', value: '428', color: 'purple' },
  { icon: Gem, label: 'Credits', value: '12,000', color: 'orange' },
  { icon: Layers3, label: 'Created', value: '20', color: 'green' },
] as const;

const badges = [Award, Trophy, Gem, Crown, BadgeCheck, Medal, Zap, Star];

const activities = [
  { icon: Video, title: 'Snow Scene Short', owner: 'by btai.work', credits: '500', time: '5 min', state: 'ongoing' },
  { icon: Palette, title: 'Brand story studio', owner: 'by btai.work', credits: '720', time: '8 min', state: 'ongoing' },
  { icon: FileText, title: 'Structured PDF', owner: 'by btai.work', credits: '1,840', time: '12 min', state: 'completed' },
  { icon: Sparkles, title: 'Portrait motion', owner: 'by btai.work', credits: '950', time: '5 min', state: 'completed' },
  { icon: WandSparkles, title: 'Product launch crew', owner: 'by Studio Creator', credits: '—', time: 'New', state: 'created' },
  { icon: Bot, title: 'Research assistant', owner: 'by Studio Creator', credits: '—', time: 'Draft', state: 'created' },
] satisfies Array<{
  icon: LucideIcon;
  title: string;
  owner: string;
  credits: string;
  time: string;
  state: HistoryTab;
}>;

type HistoryTab = 'ongoing' | 'completed' | 'created';
type TaskStatus = 'running' | 'done' | 'failed';
type WorkerStatus = 'running' | 'done' | 'failed' | 'waiting';

type WorkerStep = {
  id: string;
  name: string;
  role: string;
  description: string;
  status: WorkerStatus;
  credits?: number;
  icon: LucideIcon;
  result: string;
};

type ShowcaseTask = {
  id: string;
  title: string;
  crew: string;
  icon: LucideIcon;
  status: TaskStatus;
  progress: number;
  updated: string;
  totalCredits?: number;
  summary: string;
  workers: WorkerStep[];
};

const tasks: ShowcaseTask[] = [
  {
    id: 'pdf-gen-0726',
    title: 'Q3 strategy brief to PDF',
    crew: 'Structured PDF Studio',
    icon: FileText,
    status: 'running',
    progress: 68,
    updated: '2 minutes ago',
    summary: 'Turning source notes into a polished export-ready PDF with cover, headers, charts, tables, and section illustrations.',
    workers: [
      {
        id: 'pdf-ai-format',
        name: 'Ari',
        role: 'AI formatter',
        description: 'Normalize source notes into structured Markdown with headings and metadata blocks.',
        status: 'done',
        credits: 420,
        icon: PenTool,
        result: 'structured.md — 6 sections normalized with title, subtitle, and metadata blocks ready for layout.',
      },
      {
        id: 'pdf-illustrate',
        name: 'Lumi',
        role: 'Graphic designer',
        description: 'Generate cover and section illustrations (simple modern, flat).',
        status: 'done',
        credits: 880,
        icon: Palette,
        result: 'cover.png + 4 section illustrations exported — flat modern style, ready for placement.',
      },
      {
        id: 'pdf-charts',
        name: 'Kite',
        role: 'Chart and table designer',
        description: 'Build charts and tables from verified figures and section data.',
        status: 'running',
        credits: 12_000,
        icon: BarChart3,
        result: 'Building charts-tables pack — table 3 of 5 in progress.',
      },
      {
        id: 'pdf-verify',
        name: 'Sora',
        role: 'Data verifier',
        description: 'Validate figures, tables, and layout schema before PDF assembly.',
        status: 'waiting',
        icon: BadgeCheck,
        result: 'Output schema locked — ready to verify once chart layouts finish.',
      },
      {
        id: 'pdf-export',
        name: 'Pico',
        role: 'Format converter',
        description: 'Assemble verified content and assets into the final export-ready PDF.',
        status: 'waiting',
        icon: FileText,
        result: 'Waiting for verified data pack to assemble PDF.',
      },
    ],
  },
  {
    id: 'pdf-0725',
    title: 'Q3 product strategy brief',
    crew: 'Structured PDF Studio',
    icon: FileText,
    status: 'done',
    progress: 100,
    updated: 'Yesterday, 18:42',
    totalCredits: 1_840,
    summary: 'A polished twelve-page PDF with structured copy, diagrams and export-ready layout.',
    workers: [
      {
        id: 'pdf-write',
        name: 'Ari',
        role: 'Writer',
        description: 'Convert the source notes into a clear narrative.',
        status: 'done',
        credits: 620,
        icon: PenTool,
        result: 'Created a 1,460-word narrative across six structured sections.',
      },
      {
        id: 'pdf-design',
        name: 'Lumi',
        role: 'Graphic designer',
        description: 'Create diagrams, hierarchy and page composition.',
        status: 'done',
        credits: 910,
        icon: Palette,
        result: 'Produced twelve layouts, three diagrams and a reusable cover system.',
      },
      {
        id: 'pdf-export',
        name: 'Pico',
        role: 'Format converter',
        description: 'Validate and export the final PDF artifact.',
        status: 'done',
        credits: 310,
        icon: FileText,
        result: 'Export complete. PDF is 12 pages, 4.8 MB and passed validation.',
      },
    ],
  },
  {
    id: 'brand-0723',
    title: 'Summer product launch story',
    crew: 'Brand Story Studio',
    icon: Palette,
    status: 'done',
    progress: 100,
    updated: 'Jul 23, 14:08',
    totalCredits: 950,
    summary: 'A complete launch narrative with social cut-downs and visual directions.',
    workers: [
      {
        id: 'brand-research',
        name: 'Sora',
        role: 'Researcher',
        description: 'Organize product facts and audience insights.',
        status: 'done',
        credits: 280,
        icon: ListChecks,
        result: 'Organized 18 product facts into five audience-relevant themes.',
      },
      {
        id: 'brand-write',
        name: 'Ari',
        role: 'Writer',
        description: 'Build the launch story and channel variants.',
        status: 'done',
        credits: 670,
        icon: Sparkles,
        result: 'Delivered one master story and four channel-specific variants.',
      },
    ],
  },
  {
    id: 'portrait-0722',
    title: 'Founder portrait motion test',
    crew: 'Portrait Motion',
    icon: Image,
    status: 'failed',
    progress: 42,
    updated: 'Jul 22, 09:31',
    summary: 'The source image resolution was too low to complete a stable motion pass.',
    workers: [
      {
        id: 'portrait-read',
        name: 'Mika',
        role: 'Visual analyst',
        description: 'Inspect the source image and facial landmarks.',
        status: 'done',
        credits: 90,
        icon: Image,
        result: 'Face detected, but the source resolution is below the recommended threshold.',
      },
      {
        id: 'portrait-motion',
        name: 'Nori',
        role: 'Animator',
        description: 'Create a subtle looping portrait animation.',
        status: 'failed',
        credits: 140,
        icon: Video,
        result: 'Motion generation stopped because facial landmarks were unstable.',
      },
    ],
  },
];

const hoverLift = {
  y: -6,
  scale: 1.015,
  transition: { type: 'spring' as const, stiffness: 380, damping: 24 },
};

const tokens = [
  { name: 'Purple / primary', value: '#8A55F5', fill: 'linear-gradient(135deg,#8a55f5,#be8cff)' },
  { name: 'Orange / action', value: '#FF7A3D', fill: 'linear-gradient(135deg,#ff7a3d,#ffc85a)' },
  { name: 'Green / success', value: '#0FC28B', fill: 'linear-gradient(135deg,#0fc28b,#55e1bd)' },
  { name: 'Blue / info', value: '#4DA8FF', fill: 'linear-gradient(135deg,#4da8ff,#8271ef)' },
  { name: 'Red / error', value: '#F07178', fill: 'linear-gradient(135deg,#f07178,#e8454c)' },
] as const;

function ShowcasePanelHeader({
  icon: Icon,
  kicker,
  title,
  titleId,
  trailing,
  iconPlain,
}: {
  icon: LucideIcon;
  kicker?: string;
  title: string;
  titleId?: string;
  trailing?: ReactNode;
  iconPlain?: boolean;
}) {
  return (
    <header className="ref-detail-header">
      <div className="ref-detail-heading">
        <span
          className={iconPlain ? 'ref-detail-icon ref-detail-icon-plain' : 'ref-detail-icon'}
          aria-hidden
        >
          <Icon />
        </span>
        <div>
          {kicker ? <p className="ref-screen-kicker">{kicker}</p> : null}
          <h2 id={titleId}>{title}</h2>
        </div>
      </div>
      {trailing}
    </header>
  );
}

function ShowcaseActivityRow({
  icon: Icon,
  avatarSeed,
  avatarStatus,
  title,
  subtitle,
  meta,
  trailing,
  selected,
  rowClassName,
  iconPlain,
  onClick,
  motionProps,
}: {
  icon?: LucideIcon;
  avatarSeed?: string;
  avatarStatus?: WorkerStatus;
  title: string;
  subtitle: string;
  meta?: ReactNode;
  trailing: ReactNode;
  selected?: boolean;
  rowClassName?: string;
  iconPlain?: boolean;
  onClick?: () => void;
  motionProps?: {
    layout?: boolean;
    initial?: object;
    animate?: object;
    exit?: object;
  };
}) {
  const className = [
    'ref-activity',
    selected ? 'ref-activity-selected' : '',
    rowClassName,
  ].filter(Boolean).join(' ');
  const leading = avatarSeed
    ? <ShowcaseWorkerAvatar seed={avatarSeed} alt={title} />
    : Icon
      ? (
        <div
          className={iconPlain ? 'ref-activity-thumb ref-activity-thumb-plain' : 'ref-activity-thumb'}
          aria-hidden
        >
          <Icon />
        </div>
      )
      : null;
  const content = (
    <>
      {leading}
      <div>
        <h3>{title}</h3>
        <p>{subtitle}</p>
        {meta ? <div className="ref-activity-meta">{meta}</div> : null}
      </div>
      {trailing}
    </>
  );

  if (onClick) {
    return (
      <motion.button
        className={className}
        type="button"
        onClick={onClick}
        whileHover={{ x: 5, scale: 1.01 }}
        whileTap={{ scale: 0.99 }}
        {...motionProps}
      >
        {content}
      </motion.button>
    );
  }

  return (
    <motion.article
      className={className}
      whileHover={{ x: 5, scale: 1.01 }}
      {...motionProps}
    >
      {content}
    </motion.article>
  );
}

function UserOverview() {
  return (
    <motion.section
      className="ref-panel ref-panel-pad"
      aria-label="User and quick actions"
      whileHover={hoverLift}
    >
      <div className="ref-profile-row">
        <ShowcaseUserAvatar />
        <div>
          <p className="ref-kicker">Good afternoon!</p>
          <p className="ref-name">Studio Creator</p>
        </div>
        <button className="ref-credit" type="button">
          <Gem aria-hidden /> 12,000 <span className="ref-credit-plus"><Plus aria-hidden /></span>
        </button>
      </div>
      <div className="ref-actions">
        {quickActions.map((action) => {
          const Icon = action.icon;
          return (
          <motion.button
            className={`ref-action-card ref-action-${action.color}`}
            key={action.label}
            type="button"
            whileHover={{ y: -7, scale: 1.035 }}
            whileTap={{ scale: 0.96 }}
          >
            <span className="ref-action-icon"><Icon aria-hidden /></span>
            <span className="ref-action-label">{action.label}</span>
          </motion.button>
          );
        })}
      </div>
    </motion.section>
  );
}

const crewMarketTools = [
  { id: 'wand', icon: WandSparkles, color: '#8759f0', top: '12%', left: '22%', rotate: -14 },
  { id: 'sparkles', icon: Sparkles, color: '#be8cff', top: '16%', left: '58%', rotate: 8 },
  { id: 'file', icon: FileText, color: '#4da8ff', top: '24%', left: '36%', rotate: 12 },
  { id: 'image', icon: Image, color: '#12a678', top: '20%', left: '74%', rotate: -6 },
  { id: 'palette', icon: Palette, color: '#ff8a2c', top: '34%', left: '12%', rotate: 10 },
  { id: 'bot', icon: Bot, color: '#6554db', top: '38%', left: '48%', rotate: -9 },
  { id: 'pen', icon: PenTool, color: '#f07178', top: '46%', left: '70%', rotate: -11 },
  { id: 'mic', icon: Mic, color: '#ff9a5c', top: '52%', left: '26%', rotate: 7 },
  { id: 'video', icon: Video, color: '#0fc28b', top: '58%', left: '54%', rotate: -8 },
  { id: 'chart', icon: BarChart3, color: '#8a55f5', top: '66%', left: '16%', rotate: 6 },
  { id: 'camera', icon: Camera, color: '#4da8ff', top: '72%', left: '64%', rotate: -12 },
  { id: 'zap', icon: Zap, color: '#ffc85a', top: '80%', left: '40%', rotate: 14 },
] as const;

function CrewMarketFeature() {
  return (
    <motion.section className="ref-feature" aria-label="Crew market" whileHover={hoverLift}>
      <div className="ref-feature-tools" aria-hidden>
        {crewMarketTools.map((tool, index) => {
          const ToolIcon = tool.icon;
          return (
            <span
              className="ref-feature-tool-icon"
              key={tool.id}
              style={{
                top: tool.top,
                left: tool.left,
                animationDelay: `${index * 0.22}s`,
              }}
            >
              <span
                className="ref-feature-tool-glyph"
                style={{
                  color: tool.color,
                  transform: `rotate(${tool.rotate}deg)`,
                }}
              >
                <ToolIcon />
              </span>
            </span>
          );
        })}
      </div>
      <h2>Crew Market</h2>
      <p>Over 3000 crews are ready to automate your work.</p>
      <motion.button className="ref-white-button ref-feature-cta" type="button" whileHover={{ scale: 1.06 }} whileTap={{ scale: 0.95 }}>
        Discover your dream crew
      </motion.button>
    </motion.section>
  );
}

function ExploreChips() {
  return (
    <motion.section className="ref-panel ref-panel-pad" whileHover={hoverLift}>
      <div className="ref-section-title">
        <span>Explore Crews</span>
        <motion.button
          className="ref-arrow-button"
          type="button"
          aria-label="View all crews"
          whileHover={{ x: 3, scale: 1.08 }}
          whileTap={{ scale: 0.92 }}
        >
          <ChevronRight aria-hidden />
        </motion.button>
      </div>
      <div className="ref-chip-grid">
        {classes.map((item) => (
          <motion.div
            className={`ref-chip ref-chip-${item.color}`}
            data-level={item.level}
            key={item.title}
            whileHover={{ x: 3, scale: 1.025 }}
          >
            <span className="ref-chip-title">{item.title}</span>
            <span className="ref-chip-meta">{item.meta}</span>
          </motion.div>
        ))}
      </div>
    </motion.section>
  );
}

function ProfileCard() {
  return (
    <motion.section className="ref-panel ref-profile-panel" whileHover={hoverLift}>
      <div className="ref-profile-avatar-wrap">
        <ShowcaseUserAvatar variant="lg" />
        <motion.span className="ref-camera" aria-hidden whileHover={{ rotate: -8, scale: 1.12 }}>
          <Camera />
        </motion.span>
      </div>
      <h2>Studio Creator</h2>
      <div className="ref-level"><span>LVL:</span><span>500</span></div>
      <div className="ref-progress" aria-label="43 percent to next level">
        <span />
        <small>6,049xp / 120,980xp</small>
      </div>
      <div className="ref-stats">
        {stats.map((stat) => (
          <motion.div
            className={`ref-stat ref-stat-${stat.color}`}
            key={stat.label}
            whileHover={{ y: -5, scale: 1.035 }}
          >
            <span className="ref-stat-icon"><stat.icon aria-hidden /></span>
            <span className="ref-stat-label">{stat.label}</span>
            <span className="ref-stat-value">{stat.value}</span>
          </motion.div>
        ))}
      </div>
    </motion.section>
  );
}

function BadgeCard() {
  return (
    <motion.section className="ref-panel ref-panel-pad" whileHover={hoverLift}>
      <h2 className="ref-section-title">My Badges</h2>
      <div className="ref-badges">
        {badges.map((BadgeIcon, index) => (
          <motion.div
            className="ref-badge-medal"
            key={BadgeIcon.displayName ?? index}
            aria-label={`Badge ${index + 1}`}
            whileHover={{ y: -6, rotate: index % 2 === 0 ? -7 : 7, scale: 1.08 }}
          >
            <BadgeIcon aria-hidden />
          </motion.div>
        ))}
      </div>
    </motion.section>
  );
}

function ActivityCard() {
  const [activeTab, setActiveTab] = useState<HistoryTab>('created');
  const filteredActivities = activities.filter((activity) => activity.state === activeTab);
  const tabs: Array<{ id: HistoryTab; label: string }> = [
    { id: 'ongoing', label: 'Ongoing' },
    { id: 'completed', label: 'Completed' },
    { id: 'created', label: 'Created' },
  ];

  return (
    <motion.section className="ref-panel ref-tab-shell" whileHover={hoverLift}>
      <ShowcaseBackButton label="History" variant="gradient" className="ref-tab-heading-back" />
      <div className="ref-tabs" role="tablist" aria-label="History filters">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <motion.button
              className={`ref-tab ${isActive ? 'ref-tab-active' : ''}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.96 }}
            >
              {isActive ? <motion.span className="ref-tab-highlight" layoutId="history-tab-highlight" /> : null}
              <span className="ref-tab-label">{tab.label}</span>
            </motion.button>
          );
        })}
      </div>
      <div className="ref-filter-row"><span className="ref-filter">This week⌄</span></div>
      <AnimatePresence mode="wait">
        <motion.div
          className="ref-activity-list"
          key={activeTab}
          initial={{ opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -18 }}
          transition={{ duration: 0.2 }}
        >
          {filteredActivities.map((activity) => {
            const ActivityIcon = activity.icon;
            return (
            <ShowcaseActivityRow
              key={activity.title}
              icon={ActivityIcon}
              title={activity.title}
              subtitle={activity.owner}
              meta={
                <>
                  <span><Gem aria-hidden /> {activity.credits}</span>
                  <span><Clock3 aria-hidden /> {activity.time}</span>
                </>
              }
              trailing={
                <motion.button
                  className="ref-play-button"
                  type="button"
                  aria-label={`Open ${activity.title}`}
                  whileHover={{ scale: 1.12 }}
                  whileTap={{ scale: 0.9 }}
                >
                  {activeTab === 'ongoing' ? (
                    <LoaderCircle className="ref-spinning-icon" aria-hidden />
                  ) : activeTab === 'completed' ? (
                    <Eye aria-hidden />
                  ) : (
                    <ArrowUpRight aria-hidden />
                  )}
                </motion.button>
              }
              motionProps={{ layout: true }}
            />
            );
          })}
        </motion.div>
      </AnimatePresence>
    </motion.section>
  );
}

function BottomNavigation() {
  const [activeItem, setActiveItem] = useState('workspace');
  const items: Array<{ id: string; icon: LucideIcon; label: string }> = [
    { id: 'workspace', icon: BriefcaseBusiness, label: 'Workspace' },
    { id: 'crew', icon: UsersRound, label: 'My Crew' },
    { id: 'marketplace', icon: Store, label: 'Marketplace' },
    { id: 'profile', icon: CircleUserRound, label: 'Profile' },
  ];

  return (
    <motion.section className="ref-panel ref-bottom-nav-wrap" whileHover={hoverLift}>
      <h2 className="ref-section-title">Floating navigation</h2>
      <nav className="ref-bottom-nav" aria-label="Component navigation preview">
        {items.map(({ id, icon: Icon, label }) => {
          const isActive = activeItem === id;
          return (
          <motion.button
            className={`ref-nav-item ${isActive ? 'ref-nav-active' : ''}`}
            key={id}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            onClick={() => setActiveItem(id)}
            whileHover={{ y: -5, scale: 1.08 }}
            whileTap={{ scale: 0.94 }}
          >
            {isActive ? <motion.span className="ref-nav-highlight" layoutId="nav-highlight" /> : null}
            <span className="ref-nav-icon" aria-hidden><Icon /></span>
            <span className="ref-nav-copy">{label}</span>
          </motion.button>
          );
        })}
      </nav>
    </motion.section>
  );
}

function AiTaskPromptCard() {
  const [prompt, setPrompt] = useState('');
  const [listening, setListening] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!prompt.trim()) return;
    setSubmitted(true);
  }

  return (
    <motion.section className="ref-panel ref-panel-pad" whileHover={hoverLift}>
      <div className="ref-profile-row">
        <ShowcaseUserAvatar />
        <div>
          <p className="ref-kicker">Studio Creator</p>
          <p className="ref-name">What do you want me to do?</p>
        </div>
      </div>
      <form className="ref-showcase-form" onSubmit={handleSubmit}>
        <textarea
          value={prompt}
          onChange={(event) => {
            setPrompt(event.target.value);
            setSubmitted(false);
          }}
          placeholder="Describe your goal, for example: create a 10-second product video, or write an 800-word brand story."
          aria-label="Describe what you want the AI to do"
          rows={3}
        />
        <div className="ref-showcase-form-actions">
          <div className="ref-showcase-form-tools">
            <motion.button
              className="ref-filter"
              type="button"
              aria-label="Attach a file"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.94 }}
            >
              <Paperclip aria-hidden />
            </motion.button>
            <motion.button
              className={listening ? 'ref-filter ref-filter-recording' : 'ref-filter'}
              type="button"
              aria-label={listening ? 'Stop voice input' : 'Start voice input'}
              onClick={() => setListening((current) => !current)}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.94 }}
            >
              <Mic aria-hidden />
            </motion.button>
          </div>
          <motion.button
            className="ref-white-button ref-inline"
            type="submit"
            disabled={!prompt.trim()}
            whileHover={prompt.trim() ? { scale: 1.06 } : undefined}
            whileTap={prompt.trim() ? { scale: 0.95 } : undefined}
          >
            Start planning <ChevronRight aria-hidden />
          </motion.button>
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
            <CheckCircle2 aria-hidden /> Brief received. AI is preparing the plan.
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.section>
  );
}

function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const config = {
    running: { icon: LoaderCircle, label: 'In progress' },
    done: { icon: CheckCircle2, label: 'Done' },
    failed: { icon: XCircle, label: 'Failed' },
  } as const;
  const { icon: Icon, label } = config[status];

  return (
    <span className={`ref-status-badge ref-status-${status}`}>
      <Icon className={status === 'running' ? 'ref-spinning-icon' : undefined} aria-hidden />
      {label}
    </span>
  );
}

function WorkerStatusBadge({ status }: { status: WorkerStatus }) {
  const label = {
    running: 'In progress',
    done: 'Done',
    failed: 'Failed',
    waiting: 'Waiting',
  }[status];

  return <span className={`ref-worker-status ref-worker-${status}`}>{label}</span>;
}

function MyTasksScreen({
  selectedTaskId,
  onSelectTask,
}: {
  selectedTaskId: string;
  onSelectTask: (task: ShowcaseTask) => void;
}) {
  const [filter, setFilter] = useState<'all' | 'running' | 'done'>('all');
  const visibleTasks = filter === 'all' ? tasks : tasks.filter((task) => task.status === filter);

  return (
    <motion.section className="ref-panel" aria-labelledby="my-tasks-title" whileHover={hoverLift}>
      <ShowcasePanelHeader
        icon={BriefcaseBusiness}
        kicker="Workspace"
        title="My Tasks"
        titleId="my-tasks-title"
        trailing={<span className="ref-screen-count">{tasks.length} tasks</span>}
      />

      <div className="ref-tabs ref-my-tasks-tabs" role="tablist" aria-label="Task status">
        {([
          ['all', 'All'],
          ['running', 'In progress'],
          ['done', 'Done'],
        ] as const).map(([id, label]) => {
          const isActive = filter === id;
          return (
            <motion.button
              className={`ref-tab ${isActive ? 'ref-tab-active' : ''}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setFilter(id)}
              key={id}
              whileTap={{ scale: 0.96 }}
            >
              {isActive ? <motion.span className="ref-tab-highlight" layoutId="task-tab-highlight" /> : null}
              <span className="ref-tab-label">{label}</span>
            </motion.button>
          );
        })}
      </div>

      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div className="ref-activity-list ref-my-tasks-list" layout>
          {visibleTasks.map((task) => {
            const isSelected = task.id === selectedTaskId;
            return (
              <ShowcaseActivityRow
                key={task.id}
                icon={task.icon}
                iconPlain
                title={task.title}
                subtitle={`${task.crew} · ${task.updated}`}
                selected={isSelected}
                onClick={() => onSelectTask(task)}
                meta={
                  <>
                    {task.totalCredits ? (
                      <span><Gem aria-hidden /> {task.totalCredits.toLocaleString()}</span>
                    ) : null}
                    {task.status === 'running' ? (
                      <span><Clock3 aria-hidden /> {task.progress}%</span>
                    ) : null}
                  </>
                }
                trailing={
                  <span className={`ref-play-button ref-play-button-${task.status}`} aria-hidden>
                    {task.status === 'running' ? (
                      <LoaderCircle className="ref-spinning-icon" />
                    ) : task.status === 'done' ? (
                      <Eye />
                    ) : (
                      <XCircle />
                    )}
                  </span>
                }
                motionProps={{
                  layout: true,
                  initial: { opacity: 0, y: 8 },
                  animate: { opacity: 1, y: 0 },
                  exit: { opacity: 0, scale: 0.97 },
                }}
              />
            );
          })}
        </motion.div>
      </AnimatePresence>
    </motion.section>
  );
}

function sortWorkersForProgress(workers: WorkerStep[]) {
  const running = workers.filter((worker) => worker.status === 'running');
  const waiting = workers.filter((worker) => worker.status === 'waiting');
  const failed = workers.filter((worker) => worker.status === 'failed');
  const done = workers.filter((worker) => worker.status === 'done');
  return [...running, ...waiting, ...failed, ...done];
}

function getWorkerSequence(worker: WorkerStep, workers: WorkerStep[]) {
  return workers.indexOf(worker) + 1;
}

function computeSpentCredits(workers: WorkerStep[]) {
  return workers.reduce(
    (sum, worker) => worker.status === 'done' ? sum + (worker.credits ?? 0) : sum,
    0,
  );
}

function workerRowClassName(status: WorkerStatus) {
  return `ref-activity-worker-${status}`;
}

function workerProgressKicker(workers: WorkerStep[]) {
  const running = workers.find((worker) => worker.status === 'running');
  const waiting = workers.filter((worker) => worker.status === 'waiting');
  if (!running) return 'Tap a done step to inspect its result';

  const runningSeq = workers.indexOf(running) + 1;
  const upNext = waiting.map((worker) => workers.indexOf(worker) + 1);
  const upNextLabel = upNext.length
    ? `Up next: step ${upNext.join(', step ')}`
    : 'No pending steps';

  return `In progress: step ${runningSeq} · ${upNextLabel}`;
}

const workerPreviewSamples: Record<string, { title: string; body: string }> = {
  'pdf-ai-format': {
    title: 'structured.md',
    body: '# Q3 Strategy Brief\n## Executive summary\nRevenue grew 18% with margin expansion in core segments.\n\n## Market outlook\n- APAC demand remains strong\n- Pricing pressure in tier-2 channels\n\n## Next actions\n1. Lock Q4 narrative\n2. Finalize chart pack',
  },
  'pdf-illustrate': {
    title: 'cover.png + section illus',
    body: 'Cover: flat modern gradient with title lockup.\nSection 1–4: 1200×800 PNG, flat icons + accent panels.\nAll assets tagged and ready for PDF placement.',
  },
  'pdf-write': {
    title: 'narrative.md',
    body: '1,460 words across six structured sections with pull quotes and callouts.',
  },
  'pdf-design': {
    title: 'layout-pack.zip',
    body: 'Twelve page layouts, three diagrams, and a reusable cover system.',
  },
};

function WorkerResultInline({ worker }: { worker: WorkerStep }) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const preview = workerPreviewSamples[worker.id];

  return (
    <motion.div
      className="ref-worker-result-inline"
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
    >
      <p className="ref-worker-result-copy">{worker.result}</p>
      <div className="ref-result-preview">
        <CheckCircle2 aria-hidden />
        <span>Result is ready to preview</span>
        <motion.button
          className="ref-white-button ref-inline"
          type="button"
          aria-expanded={previewOpen}
          onClick={() => setPreviewOpen((open) => !open)}
          whileHover={{ scale: 1.06 }}
          whileTap={{ scale: 0.95 }}
        >
          <Eye aria-hidden /> View result
        </motion.button>
      </div>
      <AnimatePresence>
        {previewOpen ? (
          <motion.div
            className="ref-worker-result-dialog"
            role="dialog"
            aria-label={`${worker.name} result preview`}
            initial={{ opacity: 0, y: -6, height: 0 }}
            animate={{ opacity: 1, y: 0, height: 'auto' }}
            exit={{ opacity: 0, y: -4, height: 0 }}
          >
            <div className="ref-worker-result-dialog-head">
              <div>
                <p className="ref-screen-kicker">Sample preview</p>
                <h4>{preview?.title ?? `${worker.name} output`}</h4>
              </div>
              <motion.button
                className="ref-worker-result-dialog-close"
                type="button"
                aria-label="Close preview"
                onClick={() => setPreviewOpen(false)}
                whileTap={{ scale: 0.94 }}
              >
                <XCircle aria-hidden />
              </motion.button>
            </div>
            <pre className="ref-worker-result-dialog-body">{preview?.body ?? worker.result}</pre>
            <div className="ref-worker-result-dialog-actions">
              <motion.button className="ref-white-button ref-inline" type="button" whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }}>
                <Download aria-hidden /> Download artifact
              </motion.button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.div>
  );
}

function WorkDetailScreen({ task }: { task: ShowcaseTask }) {
  const pipelineWorkers = task.workers;
  const displayWorkers = sortWorkersForProgress(pipelineWorkers);
  const spentCredits = computeSpentCredits(pipelineWorkers);
  const [expandedWorkerId, setExpandedWorkerId] = useState<string | null>(null);

  useEffect(() => {
    setExpandedWorkerId(null);
  }, [task]);

  function handleWorkerClick(worker: WorkerStep) {
    if (worker.status !== 'done') return;
    setExpandedWorkerId((current) => current === worker.id ? null : worker.id);
  }

  return (
    <motion.section className="ref-panel" aria-labelledby="work-detail-title" whileHover={hoverLift}>
      <ShowcasePanelHeader
        icon={task.icon}
        kicker={task.crew}
        title={task.title}
        titleId="work-detail-title"
        iconPlain
        trailing={<TaskStatusBadge status={task.status} />}
      />

      <div className="ref-work-summary">
        <div>
          <p>{task.summary}</p>
        </div>
        <div className="ref-work-summary-meta">
          <span><Layers3 aria-hidden /> {task.workers.length} Workers</span>
          <span><Gem aria-hidden /> Spent: {spentCredits.toLocaleString()} Credits</span>
        </div>
      </div>

      <div className="ref-panel-section-head">
        <h2 className="ref-section-title">
          <span>Worker sequence</span>
          <span className="ref-kicker">{workerProgressKicker(pipelineWorkers)}</span>
        </h2>
      </div>
      <div className="ref-activity-list ref-worker-progress-list">
        {displayWorkers.map((worker) => {
          const sequence = getWorkerSequence(worker, pipelineWorkers);
          const isExpanded = expandedWorkerId === worker.id && worker.status === 'done';
          return (
            <div className="ref-worker-step" key={worker.id}>
              <ShowcaseActivityRow
                avatarSeed={worker.id}
                avatarStatus={worker.status}
                title={`${worker.name} · ${worker.role}`}
                subtitle={worker.description}
                selected={isExpanded}
                rowClassName={workerRowClassName(worker.status)}
                onClick={() => handleWorkerClick(worker)}
                meta={
                  <>
                    {worker.credits ? (
                      <span><Gem aria-hidden /> {worker.credits.toLocaleString()}</span>
                    ) : null}
                    <WorkerStatusBadge status={worker.status} />
                  </>
                }
                trailing={
                  <ShowcaseSequenceChipButton
                    sequence={sequence}
                    status={worker.status}
                    onClick={() => handleWorkerClick(worker)}
                  />
                }
              />
              <AnimatePresence>
                {isExpanded ? <WorkerResultInline key={worker.id} worker={worker} /> : null}
              </AnimatePresence>
            </div>
          );
        })}
      </div>

      <div className={`ref-crew-result ref-crew-result-${task.status}`}>
        <div>
          <p className="ref-screen-kicker">Crew result</p>
          <h3>{task.status === 'done' ? 'Final artifact is ready' : task.status === 'running' ? 'Crew is assembling your result' : 'Crew could not finish this work'}</h3>
          <span>{task.status === 'done' ? task.summary : task.status === 'running' ? `${task.progress}% complete · results appear here as Workers finish.` : task.summary}</span>
        </div>
        <motion.button
          className="ref-white-button ref-inline"
          type="button"
          whileHover={task.status === 'done' ? { scale: 1.06 } : undefined}
          whileTap={task.status === 'done' ? { scale: 0.95 } : undefined}
          disabled={task.status !== 'done'}
        >
          {task.status === 'done' ? <Download aria-hidden /> : <Eye aria-hidden />}
          {task.status === 'done' ? 'Download result' : 'Preview unavailable'}
        </motion.button>
      </div>
    </motion.section>
  );
}

function TokenCard() {
  return (
    <motion.section className="ref-panel ref-panel-pad" whileHover={hoverLift}>
      <h2 className="ref-section-title">Gradient tokens</h2>
      <div className="ref-token-grid">
        {tokens.map((token) => (
          <motion.div className="ref-token" key={token.name} whileHover={{ y: -4, scale: 1.025 }}>
            <span className="ref-token-swatch" style={{ background: token.fill }} />
            <span>
              <strong>{token.name}</strong>
              <small>{token.value} · 135°</small>
            </span>
          </motion.div>
        ))}
      </div>
    </motion.section>
  );
}

export function ComponentShowcasePage() {
  const [selectedTask, setSelectedTask] = useState<ShowcaseTask>(tasks[0]);
  const { mode, toggleMode } = useTheme();
  const nextMode = mode === 'dark' ? 'light' : 'dark';

  return (
    <main>
      <div className="ref-page">
        <header className="ref-hero">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: 'easeOut' }}
          >
            <p className="ref-eyebrow">
              <span className="ref-theme-dot" />
              btai.work UI system
            </p>
            <h1>
              Playful studio <span>components.</span>
            </h1>
            <p className="ref-hero-copy">
              Recreated from the supplied mobile references: soft rounded surfaces, layered gradients,
              translucent highlights, profile states, chips, badges and floating navigation.
            </p>
            <Link className="ref-catalog-switch" to="/component/3dtheme">
              View 3D orange clay theme
              <ArrowUpRight aria-hidden size={16} />
            </Link>
          </motion.div>
          <motion.button
              className="ref-theme-toggle"
              type="button"
              role="switch"
              aria-checked={mode === 'dark'}
              aria-label={`Switch to ${nextMode} mode`}
              onClick={toggleMode}
              whileHover={{ y: -3, scale: 1.03 }}
              whileTap={{ scale: 0.95 }}
            >
              <span className="ref-theme-toggle-icon">
                {mode === 'dark' ? <Moon aria-hidden /> : <Sun aria-hidden />}
              </span>
              <span>
                <strong>{mode === 'dark' ? 'Dark mode' : 'Light mode'}</strong>
                <small>Switch to {nextMode}</small>
              </span>
              <span className="ref-switch-track" aria-hidden>
                <motion.span
                  className="ref-switch-thumb"
                  animate={{ x: mode === 'dark' ? 18 : 0 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                />
              </span>
            </motion.button>
        </header>

        <section className="ref-landing-section" aria-labelledby="showcase-landing-title">
          <div className="ref-landing-section-head">
            <p className="ref-eyebrow">
              <Home aria-hidden />
              Marketing surface · Plan
            </p>
            <h2 id="showcase-landing-title" className="ref-landing-section-title">
              Landing page
            </h2>
            <p className="ref-landing-section-copy">
              Plan — Hero = unauthenticated marketing entry (brand + one headline + one line + one
              CTA). Auth = existing Google OAuth on <code>/login</code>; showcase CTA links there
              (OAuth not inlined). Default showcase skin — purple accent tokens, not clay orange.
            </p>
          </div>
          <ShowcaseLandingHero />
        </section>

        <MvpPrimitivesSection />

        <div className="ref-grid">
          <div className="ref-column">
            <UserOverview />
            <CrewMarketFeature />
            <ExploreChips />
          </div>
          <div className="ref-column">
            <ProfileCard />
            <BadgeCard />
          </div>
          <div className="ref-column">
            <ActivityCard />
            <BottomNavigation />
          </div>
        </div>

        <section className="ref-ai-section" aria-labelledby="ai-components-title">
          <header className="ref-expanded-heading">
            <div>
              <p className="ref-eyebrow"><MessageCircle aria-hidden /> AI collaboration</p>
              <h2 id="ai-components-title">AI Chat Component</h2>
              <p>Guided chat: refine the brief, review a Crew plan, Start the run, then download.</p>
            </div>
            <span className="ref-flow-note">Chat → Choose → Crew → Start → Download</span>
          </header>
          <div className="ref-ai-layout">
            <AiTaskPromptCard />
            <AiChatInteractiveDemo />
          </div>
        </section>

        <section className="ref-expanded-section" aria-labelledby="expanded-screens-title">
          <header className="ref-expanded-heading">
            <div>
              <p className="ref-eyebrow"><BriefcaseBusiness aria-hidden /> Interactive workflow</p>
              <h2 id="expanded-screens-title">Tasks to Worker results.</h2>
              <p>Select a Task, inspect its Worker sequence, then open each Worker result.</p>
            </div>
            <span className="ref-flow-note">My Tasks → Work Detail → Worker Result</span>
          </header>
          <div className="ref-workflow-grid">
            <MyTasksScreen selectedTaskId={selectedTask.id} onSelectTask={setSelectedTask} />
            <WorkDetailScreen task={selectedTask} />
          </div>
        </section>

        <div style={{ marginTop: '1rem' }}>
          <TokenCard />
        </div>
      </div>
    </main>
  );
}
