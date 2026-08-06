import type { LucideIcon } from 'lucide-react';
import { Bot, FileText, Palette, Sparkles, Video, WandSparkles } from 'lucide-react';

export type HistoryTab = 'ongoing' | 'completed' | 'created';

export type HistoryActivity = {
  id: string;
  icon: LucideIcon;
  title: string;
  owner: string;
  credits: string;
  time: string;
  state: HistoryTab;
};

export const historyActivities: HistoryActivity[] = [
  { id: '1', icon: Video, title: 'Snow Scene Short', owner: 'by btai.work', credits: '500', time: '5 min', state: 'ongoing' },
  { id: '2', icon: Palette, title: 'Brand story studio', owner: 'by btai.work', credits: '720', time: '8 min', state: 'ongoing' },
  { id: '3', icon: FileText, title: 'Structured PDF', owner: 'by btai.work', credits: '1,840', time: '12 min', state: 'completed' },
  { id: '4', icon: Sparkles, title: 'Portrait motion', owner: 'by btai.work', credits: '950', time: '5 min', state: 'completed' },
  { id: '5', icon: WandSparkles, title: 'Product launch crew', owner: 'by Studio Creator', credits: '—', time: 'New', state: 'created' },
  { id: '6', icon: Bot, title: 'Research assistant', owner: 'by Studio Creator', credits: '—', time: 'Draft', state: 'created' },
];

export const historyTabs: Array<{ id: HistoryTab; labelKey: string }> = [
  { id: 'ongoing', labelKey: 'history.tab.ongoing' },
  { id: 'completed', labelKey: 'history.tab.completed' },
  { id: 'created', labelKey: 'history.tab.created' },
];
