import { describe, expect, it } from 'vitest';
import { evaluateShortReportFloor, pdfPageCount } from './document-report-floor';

const STUB = `# 標題

兩段話就結束。這不是標準短篇研究報告。
`;

const STANDARD = `# btai.work 研究流程

## 目錄

1. 摘要
2. 研究員角色
3. 文員角色
4. 文件組裝

## 摘要

本報告說明研究員如何把證據交給文員，再由文件組裝員做成可讀的繁中 PDF。重點是結構完整，而不是兩頁 stub。

## 研究員角色

研究員先整理範圍、證據與假設，並交出足以支撐後續撰寫的大綱。每章都要有可核對的論點，而不是只有標題。

## 文員角色

文員依大綱寫成結構化 Markdown，包含目錄與摘要，並用實質段落展開各章，避免用裝飾線或模型名稱充篇幅。

## 文件組裝

組裝員只做確定性排版，不改寫正文。輸出必須是真實 PDF，且繁中可讀，讓讀者能從頭到尾核對章節。
`;

describe('evaluateShortReportFloor', () => {
  it('rejects a two-page stub', () => {
    const r = evaluateShortReportFloor(STUB);
    expect(r.ok).toBe(false);
    expect(r.reasons.join(' ')).toMatch(/目錄|摘要|body sections/);
  });

  it('accepts title + TOC + abstract + three prose sections', () => {
    const r = evaluateShortReportFloor(STANDARD);
    expect(r.ok).toBe(true);
    expect(r.hasTitle).toBe(true);
    expect(r.hasToc).toBe(true);
    expect(r.hasAbstract).toBe(true);
    expect(r.bodySectionCount).toBeGreaterThanOrEqual(3);
  });

  it('rejects chrome padding and model leaks', () => {
    const padded = `${STANDARD}\n\n---\n---\n---\nWritten by glm-4.7-flash\n`;
    const r = evaluateShortReportFloor(padded);
    expect(r.ok).toBe(false);
    expect(r.chromePadding).toBe(true);
    expect(r.modelLeak).toBe(true);
  });
});

describe('pdfPageCount', () => {
  it('reads /Type /Pages /Count', () => {
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Pages /Kids [2 0 R] /Count 4 >> endobj\n', 'latin1');
    expect(pdfPageCount(pdf)).toBe(4);
  });
});
