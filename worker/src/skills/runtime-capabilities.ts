/**
 * Runtime capability registry — truth from handlers ∩ io_contract, not config enums.
 */

export type RuntimeCapability = {
  skill_id: string;
  supported_output_mimes: string[];
  supported_config: Record<string, unknown>;
  /** Honest readiness from handler behavior, not mere registration. */
  runtime_ready: boolean;
  notes?: string;
};

const REGISTRY: Record<string, RuntimeCapability> = {
  'skill.document.assemble': {
    skill_id: 'skill.document.assemble',
    supported_output_mimes: [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ],
    supported_config: {
      output_format: ['pdf', 'docx', 'xlsx', 'pptx'],
      embed_images: [false, true],
    },
    runtime_ready: true,
    notes:
      'PDF text + JPEG-illustrated PDF; DOCX/XLSX/PPTX via Workers-safe OOXML (no SheetJS/PptxGenJS). PPTX = structured text slides only.',
  },
  'skill.image.convert': {
    skill_id: 'skill.image.convert',
    supported_output_mimes: ['image/png'],
    supported_config: {},
    runtime_ready: true,
  },
  'skill.video.process': {
    skill_id: 'skill.video.process',
    supported_output_mimes: ['video/mp4'],
    supported_config: {
      operation: ['mux_audio'],
    },
    runtime_ready: true,
    notes:
      'Ready when VIDEO_PROCESSOR Container or VIDEO_PROCESSOR_HTTP_URL (host ffmpeg) is bound. Unbound host returns needs_container (no fake MP4). Specialty Short Video Mux fails closed without backend.',
  },
  'skill.audio.convert': {
    skill_id: 'skill.audio.convert',
    supported_output_mimes: [],
    supported_config: {},
    runtime_ready: false,
    notes: 'needs_container',
  },
  'skill.media.transcribe': {
    skill_id: 'skill.media.transcribe',
    supported_output_mimes: [],
    supported_config: {},
    runtime_ready: false,
    notes: 'needs_stt_provider',
  },
  'skill.text.normalize': {
    skill_id: 'skill.text.normalize',
    supported_output_mimes: ['text/plain', 'text/markdown'],
    supported_config: {},
    runtime_ready: true,
  },
  'skill.transcript.cleanup': {
    skill_id: 'skill.transcript.cleanup',
    supported_output_mimes: ['text/plain', 'text/markdown'],
    supported_config: {},
    runtime_ready: true,
  },
};

export function getRuntimeCapability(skillId: string): RuntimeCapability | null {
  return REGISTRY[skillId] ?? null;
}

export function listRuntimeCapabilities(): RuntimeCapability[] {
  return Object.values(REGISTRY);
}

export function isConfigSupported(
  skillId: string,
  config: Record<string, unknown>,
): boolean {
  const cap = REGISTRY[skillId];
  if (!cap || !cap.runtime_ready) return false;
  const format = config.output_format;
  if (skillId === 'skill.document.assemble') {
    if (
      format != null &&
      format !== 'pdf' &&
      format !== 'docx' &&
      format !== 'xlsx' &&
      format !== 'pptx'
    ) {
      return false;
    }
  }
  return true;
}
