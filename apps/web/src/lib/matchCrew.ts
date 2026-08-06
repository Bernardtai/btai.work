import type { CrewSummary } from './api';

const crewKeywords: Record<string, string[]> = {
  'official.snow-scene-short': ['video', 'snow', 'winter', 'scene', 'motion', '短片', '影片', '视频', '雪景'],
  'official.structured-pdf-studio': ['pdf', 'document', 'report', 'brief', '文件', '報告', '简报'],
  'official.research-brief': ['research', 'study', 'analysis', '研究', '分析'],
  'official.brand-visual-draft': ['brand', 'story', 'visual', 'design', '品牌', '設計', '设计'],
  'official.social-post-pack': ['social', 'post', 'caption', '社群', '贴文'],
  'official.qa-polished-brief-pack': ['brief', 'qa', 'checklist', '質檢', '质检', '潤稿'],
};

export function matchCrewFromPrompt(prompt: string, crews: CrewSummary[]): CrewSummary | null {
  if (crews.length === 0) return null;

  const lower = prompt.toLowerCase();

  for (const crew of crews) {
    const keywords = crewKeywords[crew.id] ?? [];
    if (keywords.some((keyword) => lower.includes(keyword.toLowerCase()))) {
      return crew;
    }
    if (lower.includes(crew.title.toLowerCase())) {
      return crew;
    }
    if (crew.tags?.some((tag) => lower.includes(tag.toLowerCase()))) {
      return crew;
    }
    if (crew.description && typeof crew.description === 'string') {
      if (lower.includes(crew.description.toLowerCase().slice(0, 24))) {
        return crew;
      }
    }
  }

  return crews.find((crew) => crew.executable) ?? crews[0];
}
