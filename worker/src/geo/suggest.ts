/**
 * Geo suggestion / remapping helpers.
 * Implementation lives in remap.ts; this module keeps stable import paths.
 */
export {
  suggestGeoReplacements,
  buildGeoUnavailableDetails,
  pickBestGeoReplacement,
  type GeoReplacementSuggestion,
} from './remap';
export { capabilityClassOf } from './capability';
