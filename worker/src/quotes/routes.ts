import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { getAuthUser, requireAuth } from '../auth/middleware';
import { apiError, apiSuccess } from '../http/envelope';
import { InsufficientCreditsError } from '../ledger/errors';
import { CatalogUnavailableForQuoteError, createQuote, getQuote, QuoteValidationError } from './service';
import { assertOwnedReadyAssets, AssetOwnershipError, ALLOWED_EXECUTE_MIMES } from '../assets/ownership';
import { WORKER_GEO_UNAVAILABLE_CODE, NEEDS_REQUOTE_CODE, geoContextFromRequest } from '../geo';

export const quoteRoutes = new Hono<HonoEnv>();

quoteRoutes.post('/quotes', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const body = await c.req.json<{
    source_type: 'crew' | 'worker';
    source_id: string;
    input?: { text?: string; preserve_mode?: boolean; asset_ids?: string[] };
  }>();

  if (!body.source_type || !body.source_id) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'source_type and source_id are required.');
  }

  try {
    if (body.input?.asset_ids?.length) {
      await assertOwnedReadyAssets(c.env.DB, user.id, body.input.asset_ids, {
        allowedMimes: ALLOWED_EXECUTE_MIMES,
      });
    }
    const geo = geoContextFromRequest(c.req.raw, c.env.GEO_ROUTING_MODE);
    const quote = await createQuote(
      c.env.DB,
      user.id,
      body.source_type,
      body.source_id,
      body.input ?? {},
      c.env.ENVIRONMENT,
      {
        geo,
        videoProcessEnv: {
          VIDEO_PROCESSOR_HTTP_URL: c.env.VIDEO_PROCESSOR_HTTP_URL ?? c.env.SNOW_MUX_HTTP_URL,
          VIDEO_PROCESSOR: c.env.VIDEO_PROCESSOR ?? c.env.SNOW_MUX,
          SNOW_MUX_HTTP_URL: c.env.SNOW_MUX_HTTP_URL,
          SNOW_MUX: c.env.SNOW_MUX,
        },
      },
    );
    return apiSuccess(c, quote, 201);
  } catch (error) {
    if (error instanceof AssetOwnershipError) {
      const status = error.code === 'ASSET_NOT_FOUND' ? 404 : 400;
      return apiError(c, status, error.code, error.message);
    }
    if (error instanceof CatalogUnavailableForQuoteError) {
      return apiError(c, 503, 'CATALOG_UNAVAILABLE', 'Published catalog is unavailable.');
    }
    if (error instanceof QuoteValidationError) {
      const message =
        error.message === WORKER_GEO_UNAVAILABLE_CODE
          ? (error.userMessage ??
            'This Crew includes a role that is not available in your region. Edit the Crew or request a new Quote.')
          : error.message === NEEDS_REQUOTE_CODE
            ? (error.userMessage ??
              'The original provider cannot fulfill this role in your region. Please request a new Quote.')
          : error.message === 'DEPENDENCY_UNHEALTHY'
            ? (error.userMessage ??
              'Audio processing is temporarily unavailable. Your Credits are untouched — try again shortly or choose another Crew.')
          : (error.userMessage ?? 'My Crew cannot be quoted until steps pass validation.');
      // Attach stable code for frontend localization override.
      const details = error.message === 'DEPENDENCY_UNHEALTHY'
        ? { ...error.details, error_code: 'DEPENDENCY_UNHEALTHY' as string }
        : error.message === NEEDS_REQUOTE_CODE
          ? { ...error.details, error_code: NEEDS_REQUOTE_CODE as string }
          : error.details;
      return apiError(c, 400, error.message, message, details);
    }
    if (error instanceof Error && error.message === 'SOURCE_NOT_EXECUTABLE') {
      return apiError(c, 400, 'SOURCE_NOT_EXECUTABLE', 'This catalog item cannot be executed.');
    }
    if (error instanceof Error && error.message === 'QUOTE_SOURCE_UNSUPPORTED') {
      return apiError(c, 400, 'QUOTE_SOURCE_UNSUPPORTED', 'Quote source is not supported.');
    }
    if (
      error instanceof Error &&
      (error.message === 'WORKER_NOT_RUNTIME_READY' ||
        error.message === 'WORKER_REF_UNKNOWN' ||
        error.message === 'HANDOFF_INVALID' ||
        error.message === 'STEP_HARD_CAP' ||
        error.message === 'CREW_STEPS_EMPTY' ||
        error.message === 'READS_NOT_AVAILABLE' ||
        error.message === 'DUPLICATE_WRITE' ||
        error.message === 'EMPTY_PROMPT' ||
        error.message === 'PROMPT_INJECTION' ||
        error.message === WORKER_GEO_UNAVAILABLE_CODE)
    ) {
      return apiError(
        c,
        400,
        error.message,
        error.message === WORKER_GEO_UNAVAILABLE_CODE
          ? 'This Crew includes a role that is not available in your region.'
          : 'My Crew cannot be quoted until steps pass validation.',
      );
    }
    if (error instanceof Error && error.message.startsWith('QUOTE_')) {
      return apiError(
        c,
        400,
        'QUOTE_INVALID',
        'Quote could not be computed from published rate cards.',
      );
    }
    throw error;
  }
});

quoteRoutes.get('/quotes/:quoteId', requireAuth, async (c) => {
  const user = getAuthUser(c);
  const quote = await getQuote(c.env.DB, user.id, c.req.param('quoteId'));
  if (!quote) {
    return apiError(c, 404, 'NOT_FOUND', 'Quote not found.');
  }
  return apiSuccess(c, quote);
});

quoteRoutes.onError((error, c) => {
  if (error instanceof InsufficientCreditsError) {
    return apiError(c, 402, error.code, error.message);
  }
  throw error;
});
