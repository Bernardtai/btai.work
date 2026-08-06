/** Generated-friendly SSOT mirror of plan/official-crew-input-modes.json (keep in sync). */
export const OFFICIAL_CREW_INPUT_MODES_DOC = {
  modes: {
    text_brief: {
      purpose: 'text_brief' as const,
      accept: 'text/markdown,text/plain,.md,.txt',
      needsImage: false,
      needsText: true,
      showUpload: true,
    },
    snow_photo: {
      purpose: 'snow_photo' as const,
      accept: 'image/jpeg,image/png,.jpg,.jpeg,.png',
      needsImage: true,
      needsText: false,
      showUpload: true,
    },
    image_edit: {
      purpose: 'image_edit' as const,
      accept: 'image/jpeg,image/png,.jpg,.jpeg,.png',
      needsImage: true,
      needsText: false,
      showUpload: true,
    },
    document_upload: {
      purpose: 'document_upload' as const,
      accept:
        'application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.pdf,.docx',
      needsImage: false,
      needsDocument: true,
      needsText: false,
      showUpload: true,
    },
    video_audio_mux: {
      purpose: 'video_audio_mux' as const,
      accept: 'video/mp4,.mp4',
      acceptAudio: 'audio/mpeg,audio/mp3,audio/mp4,.mp3,.m4a',
      needsImage: false,
      needsVideo: true,
      needsAudio: false,
      needsText: false,
      showUpload: true,
    },
  },
  by_crew_id: {
    'official.structured-pdf-studio': 'text_brief',
    'official.idea-to-video-concept': 'text_brief',
    'official.social-post-pack': 'text_brief',
    'official.qa-polished-brief-pack': 'text_brief',
    'official.brand-visual-draft': 'text_brief',
    'official.photo-restyle-size-pack': 'image_edit',
    'official.mobile-wallpaper-outpaint': 'text_brief',
    'official.structured-illustrated-pdf': 'text_brief',
    'official.research-brief': 'text_brief',
    'official.document-intelligence': 'document_upload',
    'official.short-video-mux': 'video_audio_mux',
    'official.snow-scene-short': 'snow_photo',
  },
} as const;
