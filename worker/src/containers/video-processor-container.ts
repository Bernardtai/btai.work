/**
 * Cloudflare Containers DO for video_processor Worker (ffmpeg).
 *
 * Local/dev: prefer VIDEO_PROCESSOR_HTTP_URL → `npm run video-processor:server`
 * Production: enable wrangler `containers` + DO binding VIDEO_PROCESSOR
 *   (see containers/video-processor/README.md). Do not enable by default —
 *   local `wrangler dev` stays on HTTP without Docker.
 *
 * When enabling: export this class from worker/src/index.ts and add
 * containers / durable_objects / migrations from the README snippet.
 */

import { Container } from '@cloudflare/containers';

export const VIDEO_PROCESSOR_CONTAINER_PORT = 8080;
export const VIDEO_PROCESSOR_CONTAINER_CLASS_NAME = 'VideoProcessorContainer';
export const VIDEO_PROCESSOR_CONTAINER_NAME = 'video-processor';

/**
 * Proxies `/mux` + `/health` to the ffmpeg image in containers/video-processor.
 * SkillRunner reaches this via resolveVideoProcessBackend(env.VIDEO_PROCESSOR).
 */
export class VideoProcessorContainer extends Container {
  defaultPort = VIDEO_PROCESSOR_CONTAINER_PORT;
  /** Idle sleep — mux jobs are short; keep warm briefly for burst Tasks. */
  sleepAfter = '5m';
  envVars = {
    PORT: String(VIDEO_PROCESSOR_CONTAINER_PORT),
  };
}
