import type { LucideIcon } from 'lucide-react';
import {
  BarChart3,
  BadgeCheck,
  FileText,
  Image,
  ListChecks,
  Palette,
  PenTool,
  Sparkles,
  Video,
} from 'lucide-react';

export type CatalogTaskStatus = 'running' | 'done' | 'failed';
export type CatalogWorkerStatus = 'running' | 'done' | 'failed' | 'waiting';

export type CatalogWorkerStep = {
  id: string;
  name: string;
  role: string;
  description: string;
  status: CatalogWorkerStatus;
  credits?: number;
  icon: LucideIcon;
  result: string;
};

export type CatalogTask = {
  id: string;
  title: string;
  crew: string;
  icon: LucideIcon;
  status: CatalogTaskStatus;
  progress: number;
  updated: string;
  totalCredits?: number;
  summary: string;
  workers: CatalogWorkerStep[];
};

export const showcaseCatalogTasks: CatalogTask[] = [
  {
    id: 'pdf-gen-0726',
    title: 'Q3 strategy brief to PDF',
    crew: 'Structured PDF Studio',
    icon: FileText,
    status: 'running',
    progress: 68,
    updated: '2 minutes ago',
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
        id: 'pdf-export-done',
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
