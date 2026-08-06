/** Official Crew Development Workflow — public interface. */

export type * from './types';
export {
  OFFICIAL_CREW_INPUT_MODES,
  resolveOfficialCrewInputMode,
  tryResolveOfficialCrewInputMode,
  assertAllMarketsCrewsHaveInputMode,
  assertInputMatchesMode,
  inputModePurpose,
  loadOfficialCrewInputModesDoc,
} from './input-mode';
export {
  projectCrewDefinition,
  listOfficialCrewDefinitions,
  validateDefinitionShape,
  loadCrewManifest,
  manifestDirForCrew,
  assertQuoteCeilingSourcesConsistent,
} from './definition';
export {
  CAPABILITY_ADAPTER_IDS,
  preflightSeedreamPixels,
  preflightRiverflowNegativePrompt,
  preflightOutpaintExtents,
  preflightVideoProcessorHealth,
  runConstraintPreflight,
  assertConstraintsOrThrow,
  constraintsToStageResults,
  deriveConstraintsFromWorkerIds,
  seedreamPixelsForWorker,
  SEEDREAM_DEFAULT_SIZES,
  normalizeAndAssertSeedreamSize,
  resolveVideoProcessorHealthSnapshot,
} from './capability-adapters';
export type { SeedreamSizePrepareResult, VideoProcessorHealthProbeFn } from './capability-adapters';
export {
  sha256Hex,
  validateArtifactEnvelope,
  validateArtifactEnvelopeOnDisk,
  assertExactPreviewLineage,
  buildEnvelopeFromManifest,
} from './artifact-envelope';
export {
  checkCrew,
  checkAllOfficialCrews,
  summarizeReports,
  type CheckCrewOptions,
} from './lifecycle-checker';
export {
  scaffoldOfficialCrew,
  resolveScaffoldPaths,
  assertSafeOfficialCrewId,
  renderContractStub,
  renderManifestStub,
  type ScaffoldRequest,
  type ScaffoldResult,
} from './scaffold';
export {
  INCIDENT_FIXTURE_DIR,
  getIncidentFixtureDir,
  STRUCTURAL_INCIDENT_SEEDS,
  validateIncidentFixture,
  loadIncidentFixtures,
  runIncidentFixtures,
} from './incident-registry';
export {
  assertHardDependencyQuoteable,
  resolveHardDependencyHealthForQuote,
  resolveQuoteVideoProcessorHealth,
  requiresHardVideoProcessorDependency,
  HARD_VIDEO_PROCESSOR_CREW_IDS,
  OPTIONAL_MUX_CREW_IDS,
  type CapabilityHealthMap,
  type HardDependencyQuoteResult,
} from './dependency-quote-gate';
