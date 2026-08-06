/**
 * Canonical official Crew roster — derived from catalog + research pool only.
 * Do not invent crews. Target "13" is aspirational; current evidence = 12 catalog IDs.
 */

export const OFFICIAL_CATALOG_CREW_IDS = [
  'official.structured-pdf-studio',
  'official.idea-to-video-concept',
  'official.social-post-pack',
  'official.qa-polished-brief-pack',
  'official.brand-visual-draft',
  'official.snow-scene-short',
  'official.structured-illustrated-pdf',
  'official.photo-restyle-size-pack',
  'official.mobile-wallpaper-outpaint',
  'official.research-brief',
  'official.document-intelligence',
  'official.short-video-mux',
] as const;

export type OfficialCatalogCrewId = (typeof OFFICIAL_CATALOG_CREW_IDS)[number];

export const RESEARCH_POOL_CREW_IDS = [
  'official.structured-pdf-studio',
  'official.snow-scene-short',
  'official.idea-to-video-concept',
  'official.structured-illustrated-pdf',
  'official.social-post-pack',
  'official.photo-restyle-size-pack',
  'official.mobile-wallpaper-outpaint',
  'official.qa-polished-brief-pack',
  'official.brand-visual-draft',
  'official.research-brief',
] as const;

export type ResearchPoolCrewId = (typeof RESEARCH_POOL_CREW_IDS)[number];

export type CrewPublishStatus =
  | 'live_executable'
  | 'sample_verified_blocked'
  | 'blocked'
  | 'stub_no_contract';

export type OfficialCrewRosterEntry = {
  id: OfficialCatalogCrewId;
  in_research_pool: boolean;
  /** Catalog `executable` flag — must stay false until full Launch Standard PASS. */
  executable: boolean;
  publish_status: CrewPublishStatus;
  quality_status: string;
  notes: string;
};

/**
 * Single typed source for Markets / launch ops.
 * Counts: catalog 12 · research pool 10 · Markets live 12 · no 13th ID in repo evidence.
 */
export const OFFICIAL_CREW_ROSTER: OfficialCrewRosterEntry[] = [
  {
    id: 'official.structured-pdf-studio',
    in_research_pool: true,
    executable: true,
    publish_status: 'live_executable',
    quality_status: 'CONDITIONAL',
    notes: 'Editable DOCX primary; PDF reference not yet emitted',
  },
  {
    id: 'official.idea-to-video-concept',
    in_research_pool: true,
    executable: true,
    publish_status: 'live_executable',
    quality_status: 'CONDITIONAL',
    notes: 'Silent MP4 sample; BGM mux deferred',
  },
  {
    id: 'official.social-post-pack',
    in_research_pool: true,
    executable: true,
    publish_status: 'live_executable',
    quality_status: 'CONDITIONAL',
    notes: 'Live image pack PASS',
  },
  {
    id: 'official.qa-polished-brief-pack',
    in_research_pool: true,
    executable: true,
    publish_status: 'live_executable',
    quality_status: 'CONDITIONAL',
    notes: 'Live DOCX brief PASS',
  },
  {
    id: 'official.brand-visual-draft',
    in_research_pool: true,
    executable: true,
    publish_status: 'live_executable',
    quality_status: 'CONDITIONAL',
    notes: 'Live key visual PASS',
  },
  {
    id: 'official.snow-scene-short',
    in_research_pool: true,
    executable: true,
    publish_status: 'live_executable',
    quality_status: 'PASS',
    notes:
      'Live PASS aurora infra-fixed 2026-08-02; mux+BGM; blind avg 4.8; featured_rank 12; prefer landscape sources',
  },
  {
    id: 'official.structured-illustrated-pdf',
    in_research_pool: true,
    executable: true,
    publish_status: 'live_executable',
    quality_status: 'CONDITIONAL',
    notes: 'Live PASS post wrap-fix + courtyard brief; blind avg 4.8; featured_rank 8',
  },
  {
    id: 'official.photo-restyle-size-pack',
    in_research_pool: true,
    executable: true,
    publish_status: 'live_executable',
    quality_status: 'CONDITIONAL',
    notes: 'Live PASS after negativePrompt fix + letterbox trim; blind avg 5',
  },
  {
    id: 'official.mobile-wallpaper-outpaint',
    in_research_pool: true,
    executable: true,
    publish_status: 'live_executable',
    quality_status: 'CONDITIONAL',
    notes: 'Live PASS 2048→downscale→FLUX; blind avg/min 5; featured_rank 7',
  },
  {
    id: 'official.research-brief',
    in_research_pool: true,
    executable: true,
    publish_status: 'live_executable',
    quality_status: 'PASS',
    notes: 'Live PASS post ensureHonestyBanner + source-pack; blind avg 4.8; featured_rank 9; NOT live search',
  },
  {
    id: 'official.document-intelligence',
    in_research_pool: false,
    executable: true,
    publish_status: 'live_executable',
    quality_status: 'PASS',
    notes:
      'Born-digital DOCX/PDF local extract; blind avg 4.8; featured_rank 10; NOT OCR; outside research-pool-10',
  },
  {
    id: 'official.short-video-mux',
    in_research_pool: false,
    executable: true,
    publish_status: 'live_executable',
    quality_status: 'PASS',
    notes:
      'Mux-only (user video + platform/user audio); local ffmpeg HTTP runtime_ready; blind avg 4.8; featured_rank 11; NOT Idea-to-Video',
  },
];

export const ROSTER_COUNTS = {
  catalog_official: OFFICIAL_CATALOG_CREW_IDS.length,
  research_pool: RESEARCH_POOL_CREW_IDS.length,
  markets_executable: OFFICIAL_CREW_ROSTER.filter((c) => c.executable).length,
  /** Aspirational user target; not inventable without domain evidence. */
  aspirational_target: 13,
  thirteenth_crew_exists: false as const,
  thirteenth_blocker:
    'No 13th official crew id in plan/worker-catalog.json or research pool; inventing one is forbidden',
} as const;

export function getRosterEntry(id: string): OfficialCrewRosterEntry | undefined {
  return OFFICIAL_CREW_ROSTER.find((c) => c.id === id);
}
