/**
 * Short Video Mux — Launch Standard contract.
 * User short video + rights-clear audio → muxed MP4 via video_processor.
 * NOT Idea-to-Video (no generative clip). NOT silent-only publish.
 */
import { loadSeedCatalog } from './seed';

export const OFFICIAL_SHORT_VIDEO_MUX_CREW_ID = 'official.short-video-mux';

export const SHORT_VIDEO_MUX_CONTRACT = {
  id: OFFICIAL_SHORT_VIDEO_MUX_CREW_ID,
  primary_output: 'video_mp4' as const,
  face_lock_guaranteed: false as const,
  honesty: {
    mux_only: true,
    not_idea_to_video: true,
    not_generative_clip: true,
    bgm_only_when_audio_track_present: true,
  },
  steps: [
    {
      step_order: 1,
      worker_id: 'video_processor.utility.local',
      legacy_worker_id: 'video_editor.utility',
      remap_note:
        'Catalog stub was generative Seedance → mux; honest MVP is mux-only (user video + audio). Drop video_generator to avoid Idea-to-Video duplicate + paid generation.',
      writes_mime: 'video/mp4',
      reads: ['user_video', 'user_or_platform_audio'],
      writes: ['muxed.mp4'],
    },
  ],
  handoff: [] as Array<{ from_step: number; to_step: number; mime: string }>,
  safety_ip: [
    'MUST disclose: mux/post-process only — does not invent footage.',
    'MUST NOT market as Idea-to-Video or generative short.',
    'Claim BGM only when output MP4 has a verified audio stream.',
    'Platform default BGM: platform/snow/music.mp3 (design/snow/music.mp3) — first-party sample.',
    'User uploads must be rights-clear for the Task.',
    'No provider/model/prompt leak in consumer artifacts.',
  ],
  blockers: [
    'Requires video_processor runtime (VIDEO_PROCESSOR_HTTP_URL or Container) with host ffmpeg.',
    'Publish requires Official Crew Launch Standard gates (ADR-0011) + blind avg/min ≥4.',
    'Emergency rollback: Catalog executable:false.',
  ],
};

export function assertShortVideoMuxRuntimeReady(): void {
  const seed = loadSeedCatalog();
  for (const step of SHORT_VIDEO_MUX_CONTRACT.steps) {
    const worker = seed.workers.find((w) => w.id === step.worker_id);
    if (!worker) throw new Error(`missing worker ${step.worker_id}`);
    if (worker.runtime_ready !== true) {
      throw new Error(`${step.worker_id} not runtime_ready`);
    }
    if (worker.executable !== true) {
      throw new Error(`${step.worker_id} not executable`);
    }
  }
  const crew = seed.crews.find((c) => c.id === OFFICIAL_SHORT_VIDEO_MUX_CREW_ID);
  if (!crew) throw new Error('short-video-mux crew missing from catalog');
}

export function assertShortVideoMuxPublished(): void {
  const seed = loadSeedCatalog();
  const crew = seed.crews.find((c) => c.id === OFFICIAL_SHORT_VIDEO_MUX_CREW_ID);
  if (!crew) throw new Error('short-video-mux crew missing from catalog');
  if (crew.executable !== true) {
    throw new Error('short-video-mux not executable after publish gate');
  }
}
