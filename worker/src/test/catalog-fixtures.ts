import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMockD1, type MockD1 } from './mock-d1';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const catalog = JSON.parse(readFileSync(join(root, 'plan/worker-catalog.json'), 'utf8')) as {
  catalog_version: string;
  workers: Array<{
    id: string;
    display_name: string;
    display_name_en: string;
    tier: string;
    modality: string;
    output_type: string;
    price_profile_key: string;
    route_tier: string;
    catalog_tier: string;
    executable: boolean;
  }>;
  crews: Array<{
    id: string;
    title: string;
    title_en: string;
    executable: boolean;
    output_artifact_type: string;
    estimated_credits_standard: number | null;
    steps: Array<{ step_order: number; worker_id: string }>;
  }>;
};

const priceProfileCapabilities: Record<string, { capability: string; fixed_credits_per_unit: number | null; minimum_credits: number }> = {
  text_fast: { capability: 'text', fixed_credits_per_unit: null, minimum_credits: 500 },
  text_advanced: { capability: 'text', fixed_credits_per_unit: null, minimum_credits: 2000 },
  coding_standard: { capability: 'coding', fixed_credits_per_unit: null, minimum_credits: 2000 },
  image_generate: { capability: 'image_generate', fixed_credits_per_unit: 15000, minimum_credits: 15000 },
  image_edit: { capability: 'image_edit', fixed_credits_per_unit: 30000, minimum_credits: 30000 },
  video_5s: { capability: 'video_i2v', fixed_credits_per_unit: 210000, minimum_credits: 210000 },
  speech_standard: { capability: 'speech', fixed_credits_per_unit: 5200, minimum_credits: 5200 },
  ocr_page: { capability: 'ocr', fixed_credits_per_unit: 25000, minimum_credits: 25000 },
  utility_included: { capability: 'utility', fixed_credits_per_unit: 0, minimum_credits: 0 },
  web_search: { capability: 'web_search', fixed_credits_per_unit: 5000, minimum_credits: 5000 },
};

export function createCatalogMockD1(): MockD1 {
  const workers = catalog.workers.map((worker) => ({
    id: worker.id,
    owner_user_id: null,
    slug: worker.id,
    title: worker.display_name,
    visibility: 'official',
    status: 'published',
    modality: worker.modality,
    tier: worker.tier,
    output_type: worker.output_type,
    display_name_en: worker.display_name_en,
    catalog_tier: worker.catalog_tier,
  }));

  const workerVersions = catalog.workers.map((worker) => ({
    id: `wv-${worker.id}-v1`,
    worker_id: worker.id,
    version: 1,
    price_profile_key: worker.price_profile_key,
    route_tier: worker.route_tier,
    model_route: `${worker.modality}.${worker.tier}`,
    executable: worker.executable ? 1 : 0,
    published_at: '2026-07-26T00:00:00.000Z',
  }));

  const priceProfiles = Object.entries(priceProfileCapabilities).map(([key, profile]) => ({
    key,
    capability: profile.capability,
    display_name: key,
    billing_unit: 'unit',
    fixed_credits_per_unit: profile.fixed_credits_per_unit,
    minimum_credits: profile.minimum_credits,
    status: 'active',
  }));

  const crews = catalog.crews.map((crew) => ({
    id: crew.id,
    owner_user_id: 'platform-official',
    title: crew.title,
    status: 'published',
    slug: crew.id,
    executable: crew.executable ? 1 : 0,
    title_en: crew.title_en,
    output_artifact_type: crew.output_artifact_type,
    estimated_credits_standard: crew.estimated_credits_standard,
  }));

  const crewVersions = catalog.crews.map((crew) => ({
    id: `cv-${crew.id}-v1`,
    crew_id: crew.id,
    version: 1,
    published_at: '2026-07-26T00:00:00.000Z',
  }));

  const crewSteps = catalog.crews.flatMap((crew) =>
    crew.steps.map((step) => ({
      id: `cs-${crew.id}-${step.step_order}`,
      crew_version_id: `cv-${crew.id}-v1`,
      step_order: step.step_order,
      worker_version_id: `wv-${step.worker_id}-v1`,
      config_json: null,
    })),
  );

  return createMockD1({
    workers,
    worker_versions: workerVersions,
    price_profiles: priceProfiles,
    crews,
    crew_versions: crewVersions,
    crew_steps: crewSteps,
  });
}

export { catalog };
