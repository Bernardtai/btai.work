/**
 * MOCK / E2E IntentBrief fixtures — injected only when SCRIPTED_PLANNER=1
 * (independent of MOCK_AI_PROVIDERS).
 */

import { parseIntentBrief } from './intent-brief';
import {
  multilingualIllustratedPdfBrief,
  type ScriptedIntentFixture,
} from './scripted-planner';

const illustratedPdf = multilingualIllustratedPdfBrief(
  '社區咖啡店週末活動',
  '約兩頁／2-3 張圖',
);

const i2iBrief = parseIntentBrief({
  goal: 'Transform uploaded photo to watercolor PNG',
  deliverable: 'image',
  deliverables: ['image'],
  goals: {
    research: false,
    text: false,
    image: true,
    video: false,
    document: false,
    transform: true,
  },
  content_topic: 'uploaded photo style transform',
  style_media: 'watercolor',
  scale: '1 PNG',
  constraints: { format: 'png' },
  quality_bar: 'PNG output preserving subject',
  confirmation: { ready: true, confirmed: false },
  confidence: 0.9,
  unknowns: [],
  input_artifacts: [{ kind: 'asset', role: 'source_image', mime: 'image/jpeg' }],
});

const i2vBrief = parseIntentBrief({
  goal: 'Short atmospheric video from photo',
  deliverable: 'video',
  deliverables: ['video'],
  goals: {
    research: false,
    text: false,
    image: false,
    video: true,
    document: false,
    transform: false,
  },
  content_topic: 'photo to short clip',
  style_media: 'atmospheric motion',
  scale: '≤5 seconds',
  constraints: { duration: '5s', format: 'mp4' },
  quality_bar: 'MP4 ≤5s',
  confirmation: { ready: true, confirmed: false },
  confidence: 0.9,
  unknowns: [],
  input_artifacts: [{ kind: 'asset', role: 'source_image', mime: 'image/jpeg' }],
});

/** Exact strings used by Playwright scripted-mock E2E / API specs.
 * These are exact fixture keys (contract), not multilingual robustness claims.
 */
export const MOCK_E2E_INTENT_FIXTURES: ScriptedIntentFixture[] = [
  {
    fixture_key: 'e2e.pdf.illustrated.zh-TW',
    userText: '請幫我做一份含插圖的繁中推廣計劃 PDF，主題是社區咖啡店週末活動，約兩頁。',
    brief: illustratedPdf,
  },
  {
    fixture_key: 'e2e.pdf.illustrated.en',
    userText:
      'Please make an illustrated promo PDF about a community cafe weekend event, about two pages.',
    brief: illustratedPdf,
  },
  {
    fixture_key: 'e2e.i2i.watercolor.zh-TW',
    userText: '把這張照片轉成水彩風格，輸出 PNG',
    brief: i2iBrief,
  },
  {
    fixture_key: 'e2e.i2v.short.zh-TW',
    userText: '把這張照片做成 5 秒短片 MP4',
    brief: i2vBrief,
  },
  {
    fixture_key: 'e2e.pdf.plain.zh-TW',
    userText: '做一個 PDF',
    brief: parseIntentBrief({
      goal: 'PDF document',
      deliverable: 'pdf',
      deliverables: ['pdf'],
      goals: {
        research: false,
        text: true,
        image: false,
        video: false,
        document: true,
        transform: false,
      },
      content_topic: 'general PDF',
      style_media: 'plain',
      scale: 'short',
      confirmation: { ready: true, confirmed: false },
      confidence: 0.7,
      unknowns: [],
    }),
  },
  {
    fixture_key: 'e2e.pdf.illustrated.taipei',
    userText: '做一份含插圖的 PDF 推廣計劃，主題是台北 independently coffee，需要作家與組裝步驟。',
    brief: illustratedPdf,
  },
  {
    fixture_key: 'e2e.pdf.illustrated.midfail',
    userText:
      '【E2E mid-fail】請幫我做一份含插圖的繁中推廣計劃 PDF，主題是社區咖啡店週末活動，約兩頁。 __E2E_FAIL_AT_STEP=2__',
    brief: illustratedPdf,
  },
];
