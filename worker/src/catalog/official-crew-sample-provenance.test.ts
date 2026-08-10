import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadSeedCatalog } from './seed';
import { OFFICIAL_IDEA_TO_VIDEO_CREW_ID, OFFICIAL_PROPOSAL_CREW_ID, OFFICIAL_SNOW_CREW_ID, OFFICIAL_SOCIAL_POST_CREW_ID } from './official-crew-contract';
import { computeSnowQuote } from '../pricing/service';
import { assertSampleQuoteTechAllowsLive } from '../pricing/hard-cap';
import {
  creditsToPlatformUsd,
  isSnowSourceBlocked,
  loadSnowNextSampleQuote,
  resolveDefaultSnowSampleSource,
  toRepoRelativePosix,
} from './snow-next-sample-source';

const root = join(import.meta.dirname, '../../..');

describe('official crew sample provenance', () => {
  it('publishes snow after aurora infra-fixed live PASS + blind QA (with audio)', () => {
    const snow = loadSeedCatalog().crews.find((c) => c.id === OFFICIAL_SNOW_CREW_ID)!;
    expect(snow.executable).toBe(true);
    expect(snow.featured_rank).toBe(12);
    // Markets poster must be live non-scaffold (publish_invariant); design before/after kept as optional assets only.
    expect(snow.poster?.is_scaffold).toBe(false);
    expect(snow.poster?.url).toBe('/crew-samples/snow-scene-poster.jpg');
    expect(snow.samples?.some((s) => s.kind === 'video' && s.is_scaffold === false)).toBe(true);
    expect(snow.samples?.[0]?.url).toBe('/crew-samples/snow-scene-poster.jpg');
    expect(snow.samples?.[0]?.is_scaffold).toBe(false);
    const liveMp4 = snow.samples?.find((s) => s.kind === 'video');
    expect(liveMp4?.url).toBe('/crew-samples/snow-scene-sample.mp4');
    expect(liveMp4?.poster_url).toBe('/crew-samples/snow-scene-poster.jpg');
    expect(liveMp4?.is_scaffold).toBe(false);
    const manifest = join(root, 'design/official-crews/snow-scene-short/manifest.json');
    expect(existsSync(manifest)).toBe(true);
    const body = JSON.parse(readFileSync(manifest, 'utf8')) as {
      ui_replaced?: boolean;
      quality?: { verdict?: string; automated_pass?: boolean; blind_avg?: number };
      silent?: boolean;
      mux_deferred?: boolean;
      artifact_hash?: Record<string, string>;
      preview_lineage?: { preview_sha256?: string; source_artifact_sha256?: string };
    };
    expect(body.ui_replaced).toBe(true);
    expect(body.quality?.verdict).toBe('PASS');
    expect(body.quality?.automated_pass).toBe(true);
    expect(body.quality?.blind_avg).toBeGreaterThanOrEqual(4);
    expect(body.silent).toBe(false);
    expect(body.mux_deferred).toBe(false);
    expect(body.artifact_hash?.['sample.mp4']).toMatch(/^[a-f0-9]{64}$/);
    expect(body.preview_lineage?.source_artifact_sha256).toBe(body.artifact_hash?.['sample.mp4']);
    expect(existsSync(join(root, 'apps/web/public/crew-samples/snow-scene-sample.mp4'))).toBe(true);
    expect(existsSync(join(root, 'apps/web/public/crew-samples/snow-scene-poster.jpg'))).toBe(true);
    const mp4 = readFileSync(join(root, 'apps/web/public/crew-samples/snow-scene-sample.mp4'));
    expect(mp4.includes(Buffer.from('ftyp'))).toBe(true);
  });

  it('wires live proposal + idea samples without provider leak', () => {
    const catalog = loadSeedCatalog();
    const proposal = catalog.crews.find((c) => c.id === OFFICIAL_PROPOSAL_CREW_ID)!;
    const idea = catalog.crews.find((c) => c.id === OFFICIAL_IDEA_TO_VIDEO_CREW_ID)!;
    expect(proposal.poster?.is_scaffold).toBe(false);
    expect(proposal.poster?.url).toBe('/crew-samples/proposal-preview.jpg');
    expect(proposal.samples?.[0]?.['download_url']).toBe('/crew-samples/proposal-sample.docx');
    expect(idea.poster?.is_scaffold).toBe(false);
    expect(idea.samples?.every((s) => s.is_scaffold === false)).toBe(true);
    const videoSample = idea.samples?.find((s) => s.kind === 'video');
    expect(videoSample?.url).toBe('/crew-samples/idea-to-video-concept.mp4');
    expect(videoSample?.['download_url']).toBe('/crew-samples/idea-to-video-concept.mp4');
    expect(videoSample?.poster_url).toBe('/crew-samples/idea-to-video-poster.jpg');

    expect(existsSync(join(root, 'apps/web/public/crew-samples/proposal-preview.jpg'))).toBe(true);
    expect(existsSync(join(root, 'apps/web/public/crew-samples/proposal-preview.webp'))).toBe(true);
    expect(existsSync(join(root, 'apps/web/public/crew-samples/proposal-sample.docx'))).toBe(true);
    expect(existsSync(join(root, 'apps/web/public/crew-samples/idea-to-video-poster.jpg'))).toBe(true);
    expect(existsSync(join(root, 'apps/web/public/crew-samples/idea-to-video-style-frame.jpg'))).toBe(true);
    expect(existsSync(join(root, 'apps/web/public/crew-samples/idea-to-video-concept.mp4'))).toBe(true);
    expect(existsSync(join(root, 'design/official-crews/structured-pdf-studio/sample.docx'))).toBe(true);
    expect(existsSync(join(root, 'design/official-crews/idea-to-video-concept/concept.mp4'))).toBe(true);

    const mp4 = readFileSync(join(root, 'apps/web/public/crew-samples/idea-to-video-concept.mp4'));
    expect(mp4[4]).toBe(0x66); // f
    expect(mp4[5]).toBe(0x74); // t
    expect(mp4[6]).toBe(0x79); // y
    expect(mp4[7]).toBe(0x70); // p

    const serialized = JSON.stringify({ proposal: proposal.poster, idea: idea.samples });
    expect(serialized).not.toMatch(/runware|openrouter|seedance|seedream|api[_-]?key/i);
  });

  it('wires live social-post samples without provider leak', () => {
    const social = loadSeedCatalog().crews.find((c) => c.id === OFFICIAL_SOCIAL_POST_CREW_ID)!;
    expect(social.executable).toBe(true);
    expect(social.poster?.is_scaffold).toBe(false);
    expect(social.poster?.url).toBe('/crew-samples/social-post-post-1.png');
    expect(social.samples?.every((s) => s.is_scaffold === false)).toBe(true);
    expect(existsSync(join(root, 'apps/web/public/crew-samples/social-post-post-1.png'))).toBe(true);
    expect(existsSync(join(root, 'apps/web/public/crew-samples/social-post-post-1.png'))).toBe(true);
    expect(existsSync(join(root, 'apps/web/public/crew-samples/social-post-post-2.png'))).toBe(true);
    expect(existsSync(join(root, 'apps/web/public/crew-samples/social-post-post-3.png'))).toBe(true);
    expect(existsSync(join(root, 'apps/web/public/crew-samples/social-post-captions.md'))).toBe(true);
    expect(existsSync(join(root, 'design/official-crews/social-post-pack/manifest.json'))).toBe(true);

    const png = readFileSync(join(root, 'apps/web/public/crew-samples/social-post-post-1.png'));
    expect(png[0]).toBe(0x89);
    expect(png[1]).toBe(0x50);
    expect(png[2]).toBe(0x4e);
    expect(png[3]).toBe(0x47);

    const manifest = JSON.parse(
      readFileSync(join(root, 'design/official-crews/social-post-pack/manifest.json'), 'utf8'),
    ) as { quality?: { verdict?: string }; hashes?: Record<string, string> };
    expect(manifest.quality?.verdict).toBe('PASS');
    expect(manifest.hashes?.['post-1.png']).toMatch(/^[a-f0-9]{64}$/);

    const serialized = JSON.stringify({ social: social.poster, samples: social.samples });
    expect(serialized).not.toMatch(/runware|openrouter|seedance|seedream|api[_-]?key/i);
  });

  it('keeps illustrated-pdf live executable after Launch Standard PASS', () => {
    const crew = loadSeedCatalog().crews.find((c) => c.id === 'official.structured-illustrated-pdf')!;
    expect(crew.executable).toBe(true);
    expect(crew.poster?.is_scaffold).toBe(false);
    expect(crew.poster?.download_url).toBe('/crew-samples/illustrated-pdf-sample.pdf');
    expect(existsSync(join(root, 'design/official-crews/structured-illustrated-pdf/manifest.json'))).toBe(
      true,
    );
    expect(existsSync(join(root, 'design/official-crews/structured-illustrated-pdf/output.pdf'))).toBe(true);
    const pdf = readFileSync(join(root, 'design/official-crews/structured-illustrated-pdf/output.pdf'));
    expect(pdf[0]).toBe(0x25);
    expect(pdf[1]).toBe(0x50);
    expect(pdf[2]).toBe(0x44);
    expect(pdf[3]).toBe(0x46);
    const manifest = JSON.parse(
      readFileSync(join(root, 'design/official-crews/structured-illustrated-pdf/manifest.json'), 'utf8'),
    ) as {
      quality?: { verdict?: string; independent_review?: { pass?: boolean; avg?: number } };
      hashes?: Record<string, string>;
      preview_lineage?: { renderer?: string; source_artifact_sha256?: string };
    };
    expect(manifest.quality?.verdict).toBe('PASS');
    expect(manifest.quality?.independent_review?.pass).toBe(true);
    expect(manifest.quality?.independent_review?.avg).toBeGreaterThanOrEqual(4);
    expect(manifest.hashes?.['output.pdf']).toMatch(/^[a-f0-9]{64}$/i);
    expect(manifest.hashes?.['output.pdf']).not.toBe(
      '63441902f816d50850c844addec9cea663e63c92c98a561dc413efe2d66b3280',
    );
    expect(manifest.preview_lineage?.renderer).toMatch(/honest_text_extract|pdf_page_raster/);
    expect(manifest.preview_lineage?.source_artifact_sha256).toBe(manifest.hashes?.['output.pdf']);
    expect(existsSync(join(root, 'apps/web/public/crew-samples/illustrated-pdf-sample.pdf'))).toBe(true);
    expect(existsSync(join(root, 'apps/web/public/crew-samples/illustrated-pdf-preview.png'))).toBe(true);
  });

  it('keeps wallpaper-outpaint live executable after Launch Standard PASS', () => {
    const crew = loadSeedCatalog().crews.find((c) => c.id === 'official.mobile-wallpaper-outpaint')!;
    expect(crew.executable).toBe(true);
    expect(crew.steps?.length).toBeGreaterThanOrEqual(3);
    expect(crew.poster?.is_scaffold).toBe(false);
    expect(crew.poster?.url).toBe('/crew-samples/wallpaper-outpaint-preview.jpg');
    expect(crew.poster?.download_url).toBe('/crew-samples/wallpaper-outpaint.png');
    expect(existsSync(join(root, 'apps/web/public/crew-samples/wallpaper-outpaint.png'))).toBe(true);
    expect(existsSync(join(root, 'design/official-crews/mobile-wallpaper-outpaint/manifest.json'))).toBe(
      true,
    );
    const manifest = JSON.parse(
      readFileSync(join(root, 'design/official-crews/mobile-wallpaper-outpaint/manifest.json'), 'utf8'),
    ) as {
      quality?: { verdict?: string; independent_review?: { pass?: boolean; avg?: number } };
      no_retry?: boolean;
      hashes?: Record<string, string>;
      preview_lineage?: { renderer?: string; source_artifact_sha256?: string };
    };
    expect(manifest.quality?.verdict).toBe('PASS');
    expect(manifest.quality?.independent_review?.pass).toBe(true);
    expect(manifest.quality?.independent_review?.avg).toBeGreaterThanOrEqual(4);
    expect(manifest.no_retry).toBe(true);
    expect(manifest.hashes?.['outpaint.png']).toMatch(/^[a-f0-9]{64}$/i);
    expect(manifest.preview_lineage?.renderer).toBe('image_thumbnail');
    expect(manifest.preview_lineage?.source_artifact_sha256).toBe(manifest.hashes?.['outpaint.png']);
  });

  it('wires live qa-brief samples without provider leak', () => {
    const crew = loadSeedCatalog().crews.find((c) => c.id === 'official.qa-polished-brief-pack')!;
    expect(crew.executable).toBe(true);
    expect(crew.poster?.is_scaffold).toBe(false);
    expect(crew.poster?.url).toBe('/crew-samples/qa-brief-poster.png');
    expect(existsSync(join(root, 'apps/web/public/crew-samples/qa-brief-sample.docx'))).toBe(true);
    expect(existsSync(join(root, 'apps/web/public/crew-samples/qa-brief-checklist.md'))).toBe(true);
    expect(existsSync(join(root, 'design/official-crews/qa-polished-brief-pack/manifest.json'))).toBe(
      true,
    );
    const docx = readFileSync(join(root, 'apps/web/public/crew-samples/qa-brief-sample.docx'));
    expect(docx[0]).toBe(0x50);
    expect(docx[1]).toBe(0x4b);
    const manifest = JSON.parse(
      readFileSync(join(root, 'design/official-crews/qa-polished-brief-pack/manifest.json'), 'utf8'),
    ) as { quality?: { verdict?: string; independent_review?: { pass?: boolean } }; hashes?: Record<string, string> };
    expect(manifest.quality?.verdict).toBe('PASS');
    expect(manifest.quality?.independent_review?.pass).toBe(true);
    expect(manifest.hashes?.['brief.docx']).toBe(
      'aba2ec1a246f53a3401d2ba3b923ff6d9aab73d34ac9b56d8259a848a508aa94',
    );
    const serialized = JSON.stringify({ crew: crew.poster, samples: crew.samples });
    expect(serialized).not.toMatch(/runware|openrouter|seedance|seedream|api[_-]?key/i);
  });

  it('wires live brand-visual samples without provider leak', () => {
    const crew = loadSeedCatalog().crews.find((c) => c.id === 'official.brand-visual-draft')!;
    expect(crew.executable).toBe(true);
    expect(crew.poster?.is_scaffold).toBe(false);
    expect(crew.poster?.url).toBe('/crew-samples/brand-visual-key.png');
    expect(existsSync(join(root, 'apps/web/public/crew-samples/brand-visual-key.png'))).toBe(true);
    expect(existsSync(join(root, 'apps/web/public/crew-samples/brand-visual-direction.md'))).toBe(true);
    expect(existsSync(join(root, 'design/official-crews/brand-visual-draft/manifest.json'))).toBe(true);
    const png = readFileSync(join(root, 'apps/web/public/crew-samples/brand-visual-key.png'));
    expect(png[0]).toBe(0x89);
    expect(png[1]).toBe(0x50);
    const manifest = JSON.parse(
      readFileSync(join(root, 'design/official-crews/brand-visual-draft/manifest.json'), 'utf8'),
    ) as { quality?: { verdict?: string; independent_review?: { pass?: boolean } }; hashes?: Record<string, string> };
    expect(manifest.quality?.verdict).toBe('PASS');
    expect(manifest.quality?.independent_review?.pass).toBe(true);
    expect(manifest.hashes?.['key-visual.png']).toBe(
      'aa1aeed404ebb9cf8beb17f622e914582da75ffc524da0fde786282e7094c1cc',
    );
    const serialized = JSON.stringify({ crew: crew.poster, samples: crew.samples });
    expect(serialized).not.toMatch(/runware|openrouter|seedance|seedream|api[_-]?key/i);
  });

  it('publishes honest-knowledge-brief after live PASS + blind QA', () => {
    const crew = loadSeedCatalog().crews.find((c) => c.id === 'official.research-brief')!;
    expect(crew.executable).toBe(true);
    expect(crew.featured_rank).toBe(9);
    expect(existsSync(join(root, 'design/official-crews/honest-knowledge-brief/manifest.json'))).toBe(
      true,
    );
    expect(existsSync(join(root, 'design/official-crews/honest-knowledge-brief/brief.md'))).toBe(true);
    expect(
      existsSync(join(root, 'design/official-crews/honest-knowledge-brief/source-assumption-ledger.md')),
    ).toBe(true);
    const manifest = JSON.parse(
      readFileSync(join(root, 'design/official-crews/honest-knowledge-brief/manifest.json'), 'utf8'),
    ) as {
      quality?: { verdict?: string; independent_review?: { pass?: boolean; avg?: number } };
      no_retry?: boolean;
      not_live_web_search?: boolean;
      preview_lineage?: { renderer?: string; source_artifact_sha256?: string };
      hashes?: { 'brief.md'?: string };
    };
    expect(manifest.quality?.verdict).toMatch(/PASS/i);
    expect(manifest.quality?.independent_review?.pass).toBe(true);
    expect(manifest.quality?.independent_review?.avg).toBeGreaterThanOrEqual(4);
    expect(manifest.no_retry).toBe(true);
    expect(manifest.not_live_web_search).toBe(true);
    expect(manifest.preview_lineage?.renderer).toBe('honest_text_extract');
    expect(manifest.hashes?.['brief.md']).toMatch(/^[a-f0-9]{64}$/);
    expect(crew.poster?.url).toMatch(/knowledge-brief-preview/);
    expect(JSON.stringify(crew.description_i18n)).toMatch(/not live web search|非即時網搜/i);
  });

  it('publishes document-intelligence after live_local PASS + blind QA', () => {
    const crew = loadSeedCatalog().crews.find((c) => c.id === 'official.document-intelligence')!;
    expect(crew.executable).toBe(true);
    expect(crew.featured_rank).toBe(10);
    expect(existsSync(join(root, 'design/official-crews/document-intelligence/manifest.json'))).toBe(
      true,
    );
    expect(
      existsSync(join(root, 'design/official-crews/document-intelligence/intelligence-report.md')),
    ).toBe(true);
    const manifest = JSON.parse(
      readFileSync(join(root, 'design/official-crews/document-intelligence/manifest.json'), 'utf8'),
    ) as {
      quality?: { verdict?: string; independent_review?: { pass?: boolean; avg?: number } };
      not_ocr?: boolean;
      preview_lineage?: { renderer?: string };
    };
    expect(manifest.quality?.verdict).toMatch(/PASS/i);
    expect(manifest.quality?.independent_review?.pass).toBe(true);
    expect(manifest.quality?.independent_review?.avg).toBeGreaterThanOrEqual(4);
    expect(manifest.not_ocr).toBe(true);
    expect(manifest.preview_lineage?.renderer).toBe('honest_text_extract');
    expect(crew.poster?.url).toMatch(/document-intelligence-preview/);
  });

  it('publishes short-video-mux after live_local PASS + blind QA (with audio)', () => {
    const crew = loadSeedCatalog().crews.find((c) => c.id === 'official.short-video-mux')!;
    expect(crew.executable).toBe(true);
    expect(crew.featured_rank).toBe(11);
    expect(existsSync(join(root, 'design/official-crews/short-video-mux/manifest.json'))).toBe(true);
    expect(existsSync(join(root, 'design/official-crews/short-video-mux/muxed.mp4'))).toBe(true);
    expect(existsSync(join(root, 'apps/web/public/crew-samples/short-video-mux.mp4'))).toBe(true);
    const manifest = JSON.parse(
      readFileSync(join(root, 'design/official-crews/short-video-mux/manifest.json'), 'utf8'),
    ) as {
      quality?: { verdict?: string; independent_review?: { pass?: boolean; avg?: number } };
      silent?: boolean;
      has_audio?: boolean;
      not_idea_to_video?: boolean;
      preview_lineage?: { renderer?: string };
    };
    expect(manifest.quality?.verdict).toMatch(/PASS/i);
    expect(manifest.quality?.independent_review?.pass).toBe(true);
    expect(manifest.quality?.independent_review?.avg).toBeGreaterThanOrEqual(4);
    expect(manifest.silent).toBe(false);
    expect(manifest.has_audio).toBe(true);
    expect(manifest.not_idea_to_video).toBe(true);
    expect(manifest.preview_lineage?.renderer).toBe('video_frame_extract');
    expect(crew.poster?.url).toMatch(/short-video-mux\.mp4/);
    expect(crew.poster?.is_scaffold).toBe(false);
  });

  it('forbids public /crew-samples assets for non-executable official crews', () => {
    const seed = loadSeedCatalog();
    const nonExec = seed.crews.filter((c) => c.id.startsWith('official.') && !c.executable);
    for (const crew of nonExec) {
      const urls = [
        crew.poster?.url,
        crew.poster?.poster_url,
        crew.poster?.download_url,
        ...(crew.samples ?? []).flatMap((s) => [s.url, s.poster_url, s.download_url]),
      ].filter((u): u is string => typeof u === 'string' && u.length > 0);
      for (const url of urls) {
        expect(url.startsWith('/crew-samples/'), `${crew.id} → ${url}`).toBe(false);
      }
    }
  });

  it('every Markets-executable official crew has live non-scaffold PASS samples', () => {
    const seed = loadSeedCatalog();
    const executable = seed.crews.filter((c) => c.executable === true);
    expect(executable).toHaveLength(12);
    for (const crew of executable) {
      expect(crew.samples?.length).toBeGreaterThan(0);
      expect(crew.poster?.is_scaffold).toBe(false);
      const media = [crew.poster, ...(crew.samples ?? [])].filter(Boolean);
      // publish_invariant: poster must be live; require ≥1 non-scaffold media overall.
      expect(media.some((m) => m && m.is_scaffold === false)).toBe(true);
      const dir = crew.id.replace(/^official\./, '');
      // Map catalog ids to design dirs
      const manifestDir =
        crew.id === 'official.structured-pdf-studio'
          ? 'structured-pdf-studio'
          : crew.id === 'official.idea-to-video-concept'
            ? 'idea-to-video-concept'
            : crew.id === 'official.social-post-pack'
              ? 'social-post-pack'
              : crew.id === 'official.qa-polished-brief-pack'
                ? 'qa-polished-brief-pack'
                : crew.id === 'official.brand-visual-draft'
                  ? 'brand-visual-draft'
                  : crew.id === 'official.photo-restyle-size-pack'
                    ? 'photo-restyle-size-pack'
                    : crew.id === 'official.mobile-wallpaper-outpaint'
                      ? 'mobile-wallpaper-outpaint'
                      : crew.id === 'official.structured-illustrated-pdf'
                        ? 'structured-illustrated-pdf'
                        : crew.id === 'official.research-brief'
                          ? 'honest-knowledge-brief'
                          : crew.id === 'official.document-intelligence'
                            ? 'document-intelligence'
                            : crew.id === 'official.short-video-mux'
                              ? 'short-video-mux'
                              : dir;
      const manifestPath = join(root, 'design/official-crews', manifestDir, 'manifest.json');
      expect(existsSync(manifestPath), manifestPath).toBe(true);
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
        quality?: { verdict?: string };
        quality_verdict?: string;
        mock_or_live?: string;
      };
      const verdict = manifest.quality?.verdict ?? manifest.quality_verdict ?? '';
      expect(verdict).toMatch(/PASS/i);
      expect(manifest.mock_or_live === 'mock' ? false : true).toBe(true);
    }
  });

  it('locks Snow next-sample Quote package to computeSnowQuote + source gate (post wallpaper live FAIL)', () => {
    const body = loadSnowNextSampleQuote(root);
    const canonical = computeSnowQuote();
    const estPlatformUsd = creditsToPlatformUsd(canonical.max_reserved_credits);

    // Quote math still canonical; live wallpaper attempt recorded as FAIL_TECHNICAL (not Markets-replaced).
    expect(body.status).toMatch(/QUOTE_ONLY_NOT_EXECUTED|LIVE_EXECUTED_FAIL_TECHNICAL/);
    expect(body.policy?.no_auto_retry).toBe(true);
    if (body.status === 'LIVE_EXECUTED_FAIL_TECHNICAL') {
      expect(body.not_executed).toBe(false);
      expect(body.session_paid_spend_usd).toBeGreaterThan(0);
      expect(body.session_paid_spend_usd).toBeLessThanOrEqual(0.9);
      const attempt = body.last_live_attempt as {
        verdict?: string;
        markets_sample_replaced?: boolean;
        actual_provider_usd?: number;
      };
      expect(attempt?.verdict).toBe('FAIL_TECHNICAL');
      expect(attempt?.markets_sample_replaced).toBe(false);
      expect(attempt?.actual_provider_usd).toBeCloseTo(0.3424626, 6);
    } else {
      expect(body.session_paid_spend_usd).toBe(0);
      expect(body.not_executed).toBe(true);
      expect(body.policy?.no_paid_call_this_session).toBe(true);
    }

    expect(body.quote.estimated_credits).toBe(canonical.estimated_credits);
    expect(body.quote.max_reserved_credits).toBe(canonical.max_reserved_credits);
    expect(body.quote.line_items).toEqual(canonical.line_items);
    expect(body.quote.est_platform_usd).toBe(estPlatformUsd);
    expect(body.quote.hard_cap_usd).toBeGreaterThanOrEqual(body.quote.est_platform_usd);
    expect(body.quote.hard_cap_usd).toBeLessThanOrEqual(0.9);
    expect(() =>
      assertSampleQuoteTechAllowsLive({
        est_platform_usd: body.quote.est_platform_usd,
        hard_cap_usd: body.quote.hard_cap_usd,
      }),
    ).not.toThrow();

    const defaultAbs = resolveDefaultSnowSampleSource(root);
    expect(toRepoRelativePosix(root, defaultAbs)).toBe(body.recommended_candidate.path);
    expect(isSnowSourceBlocked(root, defaultAbs, body.blocked_sources).blocked).toBe(false);
    expect(body.recommended_candidate.path.includes('design/snow/')).toBe(false);
    expect(
      body.blocked_sources.some((s) => s.path === 'design/snow/IMG20260626160103.jpg'),
    ).toBe(true);
    expect(body.blocked_sources.some((s) => s.path === 'design/snow/alternate.jpg')).toBe(true);

    const wallpaper = readFileSync(defaultAbs);
    expect(wallpaper[0]).toBe(0x89);
    expect(wallpaper[1]).toBe(0x50);
    expect(createHash('sha256').update(wallpaper).digest('hex')).toBe(
      body.recommended_candidate.sha256,
    );
    expect(body.recommended_candidate.width).toBe(1024);
    expect(body.recommended_candidate.height).toBe(1024);

    expect(
      (body.current_live_sample as { sample_mp4_sha256?: string })?.sample_mp4_sha256,
    ).toBe('470d3b18cc9c51d8e95f0e28d9d10d40712d87281bf096c6cd950872a5a763c0');
  });
});
