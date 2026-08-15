import { describe, expect, it } from 'vitest';
import {
  detectPlannerContentLocale,
  plannerLanguageInstruction,
  resolvePlannerContentLocale,
  safeClarificationResult,
} from './index';
import { createPlannerStub } from './stub';

describe('planner content language', () => {
  it('detects Simplified Chinese from user text', () => {
    expect(
      detectPlannerContentLocale(
        '帮我做一个关于btai.work的推广计划，包含市场定位，最后下载成PDF',
      ),
    ).toBe('zh-CN');
  });

  it('detects Traditional Chinese from user text', () => {
    expect(
      detectPlannerContentLocale('幫我做一個關於 btai.work 的推廣計畫，包含市場定位'),
    ).toBe('zh-TW');
  });

  it('defaults Latin text to English', () => {
    expect(detectPlannerContentLocale('Create a marketing plan PDF')).toBe('en');
  });

  it('resolvePlannerContentLocale skips unmarked CJK and uses later trad/simp or fallback', () => {
    expect(resolvePlannerContentLocale(['文獻整理'])).toBe('zh-CN');
    expect(resolvePlannerContentLocale(['文獻整理', '幫我做研究並做成 PDF'])).toBe('zh-TW');
    expect(resolvePlannerContentLocale(['帮我做研究'])).toBe('zh-CN');
    expect(resolvePlannerContentLocale(['文獻整理'], 'zh-TW')).toBe('zh-TW');
    expect(resolvePlannerContentLocale(['create a math pdf'])).toBe('en');
  });

  it('safeClarificationResult follows Simplified Chinese user text', () => {
    const result = safeClarificationResult('帮我做一个推广计划');
    expect(result.kind).toBe('need_clarification');
    if (result.kind === 'need_clarification') {
      expect(result.question).toMatch(/产出|需要/);
      expect(result.options?.every((o) => /[\u4e00-\u9fff]/.test(o.label))).toBe(true);
      expect(result.options?.some((o) => /Short video|Illustrated/.test(o.label))).toBe(false);
    }
  });

  it('system language instruction requires matching user message language', () => {
    const instruction = plannerLanguageInstruction();
    expect(instruction).toMatch(/SAME language/i);
    expect(instruction).toMatch(/简体中文/);
    expect(instruction).toMatch(/option label/i);
  });

  it('stub clarification follows Simplified Chinese', async () => {
    const planner = createPlannerStub();
    const result = await planner.runTurn({ userText: '你好', history: [] });
    expect(result.kind).toBe('need_clarification');
    if (result.kind === 'need_clarification') {
      expect(result.question).toMatch(/[\u4e00-\u9fff]/);
      expect(result.options?.[0]?.label).toMatch(/[\u4e00-\u9fff]/);
    }
  });
});
