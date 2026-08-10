import {
  validateConfirmationReceipt,
  type ConfirmationReceipt,
  type RequirementFact,
  type TaskContractLite,
} from '../planner/task-contract';

export type ConsumerFactConfirmation = 'user_confirmed' | 'system_inferred';

export type ConsumerTaskContract = {
  version: 1;
  locale: 'en' | 'zh-TW' | 'zh-CN';
  confirmation_status: 'confirmed' | 'unconfirmed';
  objective: { value: string; confirmation: ConsumerFactConfirmation };
  inputs: Array<{
    mime?: string;
    role: string;
    understanding_status: 'ready' | 'partial' | 'failed' | 'pending';
    limitations: string[];
    coverage: string | null;
  }>;
  deliverables: Array<{
    mime: string;
    purpose: string;
    required: boolean;
  }>;
  must_include: Array<{ value: string; confirmation: ConsumerFactConfirmation }>;
  must_avoid: Array<{ value: string; confirmation: ConsumerFactConfirmation }>;
  acceptance: Array<{ value: string; confirmation: ConsumerFactConfirmation }>;
  preferences: {
    quality_tier: string;
    optimize_for: string;
    max_credits?: number;
    latency_preference?: string;
  };
  assumptions: string[];
  unconfirmed_facts: string[];
};

function isTaskContractLite(value: unknown): value is TaskContractLite {
  if (!value || typeof value !== 'object') return false;
  const contract = value as Partial<TaskContractLite>;
  return (
    contract.version === 1 &&
    typeof contract.objective?.value === 'string' &&
    Array.isArray(contract.inputs) &&
    Array.isArray(contract.deliverables) &&
    Array.isArray(contract.must_include) &&
    Array.isArray(contract.must_avoid) &&
    Array.isArray(contract.acceptance) &&
    Boolean(contract.preferences) &&
    (contract.locale === 'en' || contract.locale === 'zh-TW' || contract.locale === 'zh-CN')
  );
}

function isConfirmationReceipt(value: unknown): value is ConfirmationReceipt {
  if (!value || typeof value !== 'object') return false;
  const receipt = value as Partial<ConfirmationReceipt>;
  return (
    receipt.version === 1 &&
    typeof receipt.contract_hash === 'string' &&
    typeof receipt.contract_version === 'number' &&
    typeof receipt.confirmed_at === 'string' &&
    Array.isArray(receipt.covered_fact_keys)
  );
}

function factConfirmation(fact: RequirementFact<unknown>): ConsumerFactConfirmation {
  return fact.source === 'user' && fact.authority === 'control' && fact.status === 'confirmed'
    ? 'user_confirmed'
    : 'system_inferred';
}

function consumerFact(fact: RequirementFact<string>) {
  return {
    value: fact.value,
    confirmation: factConfirmation(fact),
  };
}

export async function projectConsumerTaskContract(
  storedContract: unknown,
  storedReceipt: unknown,
): Promise<ConsumerTaskContract | null> {
  if (!isTaskContractLite(storedContract)) return null;

  const receipt = isConfirmationReceipt(storedReceipt) ? storedReceipt : null;
  const validation = await validateConfirmationReceipt({
    contract: storedContract,
    receipt,
    scope: 'requirement',
  });
  const trackedFacts: Array<[string, RequirementFact<unknown>]> = [
    ['objective', storedContract.objective],
    ...storedContract.must_include.map(
      (fact, index): [string, RequirementFact<unknown>] => [`must_include.${index}`, fact],
    ),
    ...storedContract.must_avoid.map(
      (fact, index): [string, RequirementFact<unknown>] => [`must_avoid.${index}`, fact],
    ),
    ...storedContract.acceptance.map(
      (fact, index): [string, RequirementFact<unknown>] => [`acceptance.${index}`, fact],
    ),
    ['preferences.quality_tier', storedContract.preferences.quality_tier],
    ['preferences.optimize_for', storedContract.preferences.optimize_for],
  ];
  if (storedContract.preferences.max_credits) {
    trackedFacts.push(['preferences.max_credits', storedContract.preferences.max_credits]);
  }
  if (storedContract.preferences.latency_preference) {
    trackedFacts.push([
      'preferences.latency_preference',
      storedContract.preferences.latency_preference,
    ]);
  }

  const preferenceKeys = new Set([
    'preferences.quality_tier',
    'preferences.optimize_for',
    'preferences.max_credits',
    'preferences.latency_preference',
  ]);
  // Preferences already projected under `preferences` — omit from list noise.
  const nonPreferenceFacts = trackedFacts.filter(([key]) => !preferenceKeys.has(key));

  return {
    version: 1,
    locale: storedContract.locale,
    confirmation_status: validation.ok ? 'confirmed' : 'unconfirmed',
    objective: consumerFact(storedContract.objective),
    inputs: storedContract.inputs.map((input) => ({
      ...(input.mime ? { mime: input.mime } : {}),
      role: input.role,
      understanding_status: input.understanding_status,
      limitations: input.limitations ?? [],
      coverage: input.coverage ?? null,
    })),
    deliverables: storedContract.deliverables.map((deliverable) => ({
      mime: deliverable.mime,
      purpose: deliverable.purpose,
      required: deliverable.required,
    })),
    must_include: storedContract.must_include.map(consumerFact),
    must_avoid: storedContract.must_avoid.map(consumerFact),
    acceptance: storedContract.acceptance.map(consumerFact),
    preferences: {
      quality_tier: storedContract.preferences.quality_tier.value,
      optimize_for: storedContract.preferences.optimize_for.value,
      ...(storedContract.preferences.max_credits
        ? { max_credits: storedContract.preferences.max_credits.value }
        : {}),
      ...(storedContract.preferences.latency_preference
        ? { latency_preference: storedContract.preferences.latency_preference.value }
        : {}),
    },
    assumptions: nonPreferenceFacts
      .filter(([, fact]) => fact.source === 'system_default' || fact.source === 'inferred')
      .map(([, fact]) => String(fact.value)),
    unconfirmed_facts: nonPreferenceFacts
      .filter(([, fact]) => factConfirmation(fact) !== 'user_confirmed')
      .map(([, fact]) => String(fact.value)),
  };
}
