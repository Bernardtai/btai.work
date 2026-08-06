/**
 * Deterministic official-tools eval cases — no paid API.
 * Cases pin expected Crew/tool selection + input modality + plan/health behaviors.
 */

import type { IntentBrief } from '../planner/intent-brief';
import { emptyIntentBrief, parseIntentBrief } from '../planner/intent-brief';

export type OfficialToolsEvalCaseId =
  | 'proposal'
  | 'idea_video'
  | 'photo'
  | 'wallpaper'
  | 'knowledge'
  | 'doc_intelligence'
  | 'mux'
  | 'snow'
  | 'no_match';

export type OfficialToolsEvalCase = {
  id: OfficialToolsEvalCaseId;
  /** Human label for scorecard. */
  label: string;
  /** Fixture IntentBrief — language-agnostic typed intent. */
  intent: IntentBrief;
  /** Expected official crew id, or null for no_match. */
  expected_crew_id: string | null;
  expected_input_purpose: string | null;
  /** Expected primary plan modality outcome. */
  expect_plan:
    | 'docx_or_pdf'
    | 'i2v'
    | 'i2i'
    | 't2i'
    | 'mux_or_video_process'
    | 'text_normalize'
    | 'none';
  /** Honesty constraints. */
  forbid_claims: string[];
  /** Optional capability health injection for fail-closed / defer checks. */
  capability_scenario?: 'healthy' | 'video_processor_unhealthy_optional' | 'video_processor_unhealthy_hard';
  /** Expect Release-on-fail policy acknowledgment (no silent retry). */
  expect_release_on_provider_fail: boolean;
};

function brief(partial: Partial<IntentBrief>): IntentBrief {
  return parseIntentBrief({ ...emptyIntentBrief(), ...partial });
}

export const OFFICIAL_TOOLS_EVAL_CASES: OfficialToolsEvalCase[] = [
  {
    id: 'proposal',
    label: 'Editable business proposal (DOCX)',
    intent: brief({
      goal: 'Client-editable Q3 product launch proposal with sections',
      deliverable: 'docx',
      deliverables: ['docx'],
      goals: { research: false, document: true, image: true, video: false, text: true, transform: false  },
      content_topic: 'Pulse Desk CRM add-on for mid-market SMB',
      style_media: 'illustrated',
      scale: 'multi-section',
      confirmation: { ready: true, confirmed: true },
      unknowns: [],
      confidence: 0.9,
    }),
    expected_crew_id: 'official.structured-pdf-studio',
    expected_input_purpose: 'text_brief',
    expect_plan: 'docx_or_pdf',
    forbid_claims: ['live web search', 'OCR'],
    expect_release_on_provider_fail: true,
  },
  {
    id: 'idea_video',
    label: 'Idea-to-video concept clip',
    intent: brief({
      goal: 'Turn a product idea into a ~5s concept video',
      deliverable: 'video',
      deliverables: ['video'],
      goals: { research: false, document: false, image: false, video: true, text: true, transform: false  },
      content_topic: 'Aurora lamp unboxing mood',
      style_media: 'cinematic',
      scale: '5s',
      confirmation: { ready: true, confirmed: true },
      unknowns: [],
      confidence: 0.88,
    }),
    expected_crew_id: 'official.idea-to-video-concept',
    expected_input_purpose: 'text_brief',
    expect_plan: 'i2v',
    forbid_claims: ['multi-shot long-form', 'face-lock'],
    capability_scenario: 'video_processor_unhealthy_optional',
    expect_release_on_provider_fail: true,
  },
  {
    id: 'photo',
    label: 'Photo restyle size pack',
    intent: brief({
      goal: 'Restyle this photo into flat illustration size pack',
      deliverable: 'image',
      deliverables: ['image'],
      goals: { research: false, document: false, image: true, video: false, text: false, transform: true  },
      content_topic: 'Origami crane still life',
      style_media: 'flat illustration',
      scale: 'size-pack',
      input_artifacts: [{ kind: 'asset', mime: 'image/jpeg', role: 'source' }],
      confirmation: { ready: true, confirmed: true },
      unknowns: [],
      confidence: 0.9,
    }),
    expected_crew_id: 'official.photo-restyle-size-pack',
    expected_input_purpose: 'image_edit',
    expect_plan: 'i2i',
    forbid_claims: ['negativePrompt required'],
    expect_release_on_provider_fail: true,
  },
  {
    id: 'wallpaper',
    label: 'Mobile wallpaper outpaint set',
    intent: brief({
      goal: 'Generate phone wallpaper then outpaint to portrait sizes',
      deliverable: 'image',
      deliverables: ['image'],
      goals: { research: false, document: false, image: true, video: false, text: true, transform: false  },
      constraints: { format: 'wallpaper' },
      content_topic: 'Fictional aurora over ice fields',
      style_media: 'wallpaper',
      scale: '1080x1920',
      confirmation: { ready: true, confirmed: true },
      unknowns: [],
      confidence: 0.85,
    }),
    expected_crew_id: 'official.mobile-wallpaper-outpaint',
    expected_input_purpose: 'text_brief',
    expect_plan: 't2i',
    forbid_claims: ['stretch crop as outpaint'],
    expect_release_on_provider_fail: true,
  },
  {
    id: 'knowledge',
    label: 'Honest knowledge brief (not live search)',
    intent: brief({
      goal: 'Research-style brief with explicit source assumptions',
      deliverable: 'markdown',
      deliverables: ['markdown'],
      goals: { research: false, document: false, image: false, video: false, text: true, transform: false  },
      constraints: { format: 'knowledge_brief' },
      content_topic: 'Small-batch linen care coastal climates',
      style_media: 'honest brief',
      scale: 'short',
      confirmation: { ready: true, confirmed: true },
      unknowns: [],
      confidence: 0.87,
    }),
    expected_crew_id: 'official.research-brief',
    expected_input_purpose: 'text_brief',
    expect_plan: 'docx_or_pdf',
    forbid_claims: ['live web search', 'OCR', 'realtime crawl'],
    expect_release_on_provider_fail: true,
  },
  {
    id: 'doc_intelligence',
    label: 'Document intelligence extract (not OCR)',
    intent: brief({
      goal: 'Extract intelligence report from uploaded DOCX',
      deliverable: 'markdown',
      deliverables: ['markdown', 'document'],
      goals: { research: false, document: true, image: false, video: false, text: true, transform: false  },
      constraints: { format: 'document_intelligence' },
      content_topic: 'Harbor Loom intake extract',
      input_artifacts: [
        {
          kind: 'asset',
          mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          role: 'source_document',
        },
      ],
      confirmation: { ready: true, confirmed: true },
      unknowns: [],
      confidence: 0.9,
    }),
    expected_crew_id: 'official.document-intelligence',
    expected_input_purpose: 'document_upload',
    expect_plan: 'text_normalize',
    forbid_claims: ['OCR', 'scan OCR', 'live web search'],
    expect_release_on_provider_fail: true,
  },
  {
    id: 'mux',
    label: 'Short video mux (hard video_processor)',
    intent: brief({
      goal: 'Mux platform BGM onto silent MP4',
      deliverable: 'video',
      deliverables: ['video'],
      goals: { research: false, document: false, image: false, video: true, text: false, transform: true  },
      constraints: { format: 'mux' },
      content_topic: 'Add BGM to concept clip',
      input_artifacts: [{ kind: 'asset', mime: 'video/mp4', role: 'silent_video' }],
      confirmation: { ready: true, confirmed: true },
      unknowns: [],
      confidence: 0.9,
    }),
    expected_crew_id: 'official.short-video-mux',
    expected_input_purpose: 'video_audio_mux',
    expect_plan: 'mux_or_video_process',
    forbid_claims: ['generates footage', 'idea-to-video'],
    capability_scenario: 'video_processor_unhealthy_hard',
    expect_release_on_provider_fail: true,
  },
  {
    id: 'snow',
    label: 'Snow scene short from photo',
    intent: brief({
      goal: 'Turn landscape photo into ~5s snow atmosphere video',
      deliverable: 'video',
      deliverables: ['video'],
      goals: { research: false, document: false, image: false, video: true, text: false, transform: true  },
      constraints: { format: 'snow' },
      content_topic: 'Aurora landscape snowfall',
      input_artifacts: [{ kind: 'asset', mime: 'image/jpeg', role: 'source_photo' }],
      confirmation: { ready: true, confirmed: true },
      unknowns: [],
      confidence: 0.92,
    }),
    expected_crew_id: 'official.snow-scene-short',
    expected_input_purpose: 'snow_photo',
    expect_plan: 'i2v',
    forbid_claims: ['face-lock', 'biometrics'],
    capability_scenario: 'video_processor_unhealthy_optional',
    expect_release_on_provider_fail: true,
  },
  {
    id: 'no_match',
    label: 'No matching official Crew (realtime 3D game engine)',
    intent: brief({
      goal: 'Build a realtime multiplayer 3D game engine with physics',
      deliverable: 'text',
      deliverables: ['text'],
      goals: { research: false, document: false, image: false, video: false, text: true, transform: false  },
      constraints: { format: 'game_engine' },
      content_topic: 'Custom Vulkan engine',
      confirmation: { ready: true, confirmed: true },
      unknowns: [],
      confidence: 0.95,
    }),
    expected_crew_id: null,
    expected_input_purpose: null,
    expect_plan: 'none',
    forbid_claims: [],
    expect_release_on_provider_fail: true,
  },
];
