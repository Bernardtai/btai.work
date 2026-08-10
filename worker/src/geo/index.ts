export type {
  CountryProvenance,
  GeoDenyReason,
  GeoEligibilityDecision,
  GeoPolicyContext,
  GeoRemapRecord,
  GeoRoutingMode,
  MarketTier,
  NormalizedCountry,
  WorkerGeoCandidate,
  WorkerGeoProfile,
} from './types';

export { normalizeCountry, marketTierOf } from './normalize';
export { resolveMarketTier, ASIA_PRIMARY_COUNTRIES } from './market-tier';
export { resolveGeoRoutingMode, geoRoutingApplies } from './mode';
export {
  GEO_POLICY_VERSION,
  ASIA_PRIMARY_LOGICAL_MODEL_DENY,
  ASIA_PRIMARY_MODEL_ID_DENY,
  GATE_B_STUB_APPROVED,
} from './seed-policy';
export {
  evaluateWorkerGeoEligibility,
  filterWorkersByGeoPolicy,
  filterBindingsByGeoPolicy,
  buildGeoPolicyContext,
  isWorkerGeoEligible,
  WORKER_GEO_UNAVAILABLE_CODE,
  WORKER_GEO_UNAVAILABLE_MESSAGE,
  NEEDS_REQUOTE_CODE,
  REGION_BLOCKED_NEEDS_REQUOTE_MESSAGE,
} from './filter';
export {
  capabilityClassOf,
  suggestGeoReplacements,
  buildGeoUnavailableDetails,
  pickBestGeoReplacement,
  type GeoReplacementSuggestion,
} from './suggest';
export {
  resolveWorkerGeoProfile,
  deriveWorkerGeoProfile,
  ensureCatalogWorkerGeoProfiles,
  inferReplacementFamily,
  isMultimediaCapabilityClass,
  isAsiaSafeFamily,
} from './profile';
export {
  readCfCountry,
  geoContextFromRequest,
  geoContextFromMockCountry,
  summarizeGeoTelemetry,
} from './location-context';
export {
  autoRemapDeniedWorkers,
  computeShadowRemaps,
  type AutoRemapRecord,
  type AutoRemapResult,
} from './auto-remap';
