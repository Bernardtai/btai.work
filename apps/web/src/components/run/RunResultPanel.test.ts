import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RunResultPanel } from './RunResultPanel';

const labels = {
  crewResult: 'Crew result',
  finalReady: 'Final ready',
  download: 'Download',
  downloadZip: 'Download zip',
  openFile: 'Open',
  downloadFile: 'Download file',
  file: 'File',
  pdfFile: 'PDF document',
  previewImage: 'Result image',
  previewVideo: 'Result video',
  previewAudio: 'Result audio',
};

describe('RunResultPanel', () => {
  it('omits Crew 成果 / 最終成品已就緒 kicker titles; keeps work title + preview + download', () => {
    const html = renderToStaticMarkup(
      createElement(RunResultPanel, {
        subtitle: '海边真实雨景风格转换',
        artifacts: [
          {
            id: 'art-img',
            mime: 'image/png',
            title: 'result.png',
            objectUrl: 'blob:image',
          },
        ],
        onDownload: () => undefined,
        labels,
        downloadReady: true,
      }),
    );

    expect(html).not.toContain('Crew result');
    expect(html).not.toContain('Final ready');
    expect(html).not.toContain('ref-screen-kicker');
    expect(html).toContain('海边真实雨景风格转换');
    expect(html).toContain('blob:image');
    expect(html).toContain('object-contain');
    expect(html).toContain('data-testid="crew-run-download"');
    expect(html).toContain('Download');
  });

  it('renders Markdown as a concise file card without expanding its body', () => {
    const html = renderToStaticMarkup(
      createElement(RunResultPanel, {
        artifacts: [
          {
            id: 'art-md',
            mime: 'text/markdown',
            title: 'research-notes.md',
            previewText: 'THIS LONG INTERMEDIATE BODY MUST NOT APPEAR',
            objectUrl: 'blob:markdown',
          },
        ],
        onDownload: () => undefined,
        labels,
      }),
    );

    expect(html).toContain('/file-icons/md.svg');
    expect(html).toContain('research-notes.md');
    expect(html).not.toContain('THIS LONG INTERMEDIATE BODY MUST NOT APPEAR');
  });

  it('renders MP3 and WAV artifacts with native audio controls', () => {
    const html = renderToStaticMarkup(
      createElement(RunResultPanel, {
        artifacts: [
          {
            id: 'art-audio',
            mime: 'audio/mpeg',
            title: 'theme.mp3',
            objectUrl: 'blob:audio',
          },
        ],
        onDownload: () => undefined,
        labels,
      }),
    );

    expect(html).toContain('<audio');
    expect(html).toContain('controls=""');
    expect(html).toContain('aria-label="Result audio"');
  });

  it('opens PDF previews in a protected new tab', () => {
    const html = renderToStaticMarkup(
      createElement(RunResultPanel, {
        artifacts: [
          {
            id: 'art-pdf',
            mime: 'application/pdf',
            title: 'launch-brief.pdf',
            objectUrl: 'blob:pdf',
          },
        ],
        onDownload: () => undefined,
        labels,
      }),
    );

    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('>Open</a>');
  });
});
