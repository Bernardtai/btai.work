import {
  BadgeCheck,
  BarChart3,
  FileText,
  Palette,
  PenTool,
  Sparkles,
  Video,
  type LucideIcon,
} from 'lucide-react';

export type MockTaskStatus = 'idle' | 'running' | 'done' | 'failed';
export type MockWorkerStatus = 'running' | 'done' | 'failed' | 'waiting';

export type MockWorkerStep = {
  id: string;
  name: string;
  role: string;
  description: string;
  status: MockWorkerStatus;
  credits?: number;
  icon: LucideIcon;
  result: string;
};

export type MockTask = {
  id: string;
  title: string;
  crew: string;
  /** Marketing / intro slug for `/crews/:slug`. Missing → no crew link. */
  crewSlug?: string;
  icon: LucideIcon;
  status: MockTaskStatus;
  progress: number;
  updated: string;
  totalCredits?: number;
  summary: string;
  /** Client mock prompt for re-running the crew on this task. */
  runInput: string;
  workers: MockWorkerStep[];
};

export function cloneMockWorker(worker: MockWorkerStep): MockWorkerStep {
  return { ...worker };
}

export function cloneMockTask(task: MockTask): MockTask {
  return {
    ...task,
    workers: task.workers.map(cloneMockWorker),
  };
}

export const mockTasks: MockTask[] = [
  {
    id: 'pdf-gen-0726',
    title: 'Q3 strategy brief to PDF',
    crew: 'Structured PDF Studio',
    crewSlug: 'official.structured-pdf-studio',
    icon: FileText,
    status: 'running',
    progress: 68,
    updated: '2 minutes ago',
    runInput:
      'Turn the Q3 strategy notes into a polished export-ready PDF with cover, charts, and section illustrations.',
    summary:
      'Turning source notes into a polished export-ready PDF with cover, headers, charts, tables, and section illustrations.',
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
    id: 'snow-demo',
    title: 'Snow Scene Short',
    crew: 'Official crew',
    crewSlug: 'official.snow-scene-short',
    icon: Video,
    status: 'done',
    progress: 100,
    updated: 'Yesterday, 18:42',
    totalCredits: 640,
    runInput: 'Animate this winter portrait into a 5-second snow atmosphere clip with music.',
    summary: 'A 5-second snow atmosphere clip with music overlay, ready to download.',
    workers: [
      {
        id: 'snow-analyze',
        name: 'Mika',
        role: 'Visual analyst',
        description: 'Read the photo and decide portrait vs environment motion.',
        status: 'done',
        credits: 120,
        icon: Video,
        result: 'Portrait detected — subtle limb reaction with dynamic snowfall applied.',
      },
      {
        id: 'snow-animate',
        name: 'Nori',
        role: 'Animator',
        description: 'Generate a 5s I2V clip with dynamic snow and atmosphere.',
        status: 'done',
        credits: 480,
        icon: Sparkles,
        result: '5s MP4 exported — silent I2V with music overlay staged for download.',
      },
    ],
  },
  {
    id: 'brand-story',
    title: 'Brand story studio',
    crew: 'Brand Story Studio',
    crewSlug: 'official.brand-visual-draft',
    icon: Palette,
    status: 'idle',
    progress: 0,
    updated: 'Jul 23, 14:08',
    runInput: 'Build a launch narrative with social cut-downs and visual directions.',
    summary: 'Building a launch narrative with social cut-downs and visual directions.',
    workers: [
      {
        id: 'brand-research',
        name: 'Sora',
        role: 'Researcher',
        description: 'Organize product facts and audience insights.',
        status: 'waiting',
        credits: 280,
        icon: PenTool,
        result: 'Organized 18 product facts into five audience-relevant themes.',
      },
      {
        id: 'brand-write',
        name: 'Ari',
        role: 'Writer',
        description: 'Build the launch story and channel variants.',
        status: 'waiting',
        credits: 670,
        icon: Sparkles,
        result: 'Drafting master story — two of four channel variants complete.',
      },
    ],
  },
];

export function getMockTask(taskId: string | undefined): MockTask | undefined {
  if (!taskId) return undefined;
  return mockTasks.find((task) => task.id === taskId);
}

export const defaultMockTaskId = mockTasks[0]?.id ?? '';
