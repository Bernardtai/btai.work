import type { PlannerResult } from '../../lib/api';

type MessageLike = {
  sender: string;
  id?: string;
  plannerResult?: PlannerResult | null;
};

export function hasCrewPlanInMessages(messages: MessageLike[]): boolean {
  return messages.some((m) => m.sender === 'ai' && m.plannerResult?.kind === 'crew_plan');
}

export function shouldShowBuildCrewCta(options: {
  result: PlannerResult | null | undefined;
  messages: MessageLike[];
  messageId: string;
  building: boolean;
  isLatestAiMessage: boolean;
}): boolean {
  const { result, messages, building, isLatestAiMessage } = options;
  if (!result || result.kind !== 'no_match' || !result.build_crew_cta) return false;
  if (building || hasCrewPlanInMessages(messages)) return false;
  return isLatestAiMessage;
}
