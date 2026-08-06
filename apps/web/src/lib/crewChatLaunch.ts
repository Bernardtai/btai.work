import type { Locale } from '../i18n';
import { APP_MARKETS_PATH } from './routes';

export type CrewDetailNavigationType = 'POP' | 'PUSH' | 'REPLACE';

export function resolveCrewDetailBackTarget(
  navigationType: CrewDetailNavigationType,
  from?: string,
): -1 | typeof APP_MARKETS_PATH {
  if (from === APP_MARKETS_PATH) return APP_MARKETS_PATH;
  return navigationType === 'PUSH' ? -1 : APP_MARKETS_PATH;
}

type CrewInputQuestionContext = {
  title: string;
  inputLabel?: string | null;
};

export function buildCrewInputQuestion(
  locale: Locale,
  { title, inputLabel }: CrewInputQuestionContext,
): string {
  const input = inputLabel?.trim();

  if (locale === 'zh-TW') {
    return input
      ? `準備開始「${title}」。請提供${input}，並補充這次製作的目標與偏好。`
      : `準備開始「${title}」。請提供你的目標、來源素材與製作偏好。`;
  }
  if (locale === 'zh-CN') {
    return input
      ? `准备开始「${title}」。请提供${input}，并补充这次制作的目标与偏好。`
      : `准备开始「${title}」。请提供你的目标、来源素材与制作偏好。`;
  }
  return input
    ? `Let's start ${title}. Please provide the ${input}, along with your goal and preferences for this build.`
    : `Let's start ${title}. Please provide your goal, source material, and preferences for this build.`;
}
