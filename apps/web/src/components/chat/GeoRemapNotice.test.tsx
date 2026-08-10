import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { ChatWorkerSequence } from '../showcase/ChatWorkerSequence';

const baseWorker = {
  id: 'w1',
  name: 'Writer',
  role: '',
  description: 'Write content',
  status: 'waiting' as const,
};

function render(props: React.ComponentProps<typeof ChatWorkerSequence>): string {
  return renderToString(React.createElement(ChatWorkerSequence, props));
}

describe('GeoRemapNotice in ChatWorkerSequence', () => {
  it('renders nothing when geoRemapNotice is absent', () => {
    const html = render({ workers: [baseWorker] });
    expect(html).not.toContain('data-testid="geo-remap-notice"');
  });

  it('renders nothing when geoRemapNotice is empty array', () => {
    const html = render({
      workers: [baseWorker],
      geoRemapNotice: [],
      geoRemapNoticeLabel: 'Using an equivalent role — price may change',
    });
    expect(html).not.toContain('data-testid="geo-remap-notice"');
  });

  it('renders notice when geoRemapNotice is present with label', () => {
    const html = render({
      workers: [baseWorker],
      geoRemapNotice: [{ original_worker_ref: 'w1', remapped_worker_ref: 'w2' }],
      geoRemapNoticeLabel: 'Using an equivalent role — price may change',
    });
    expect(html).toContain('data-testid="geo-remap-notice"');
    expect(html).toContain('Using an equivalent role — price may change');
  });

  it('does not leak model/provider/key in notice', () => {
    const html = render({
      workers: [baseWorker],
      geoRemapNotice: [
        {
          original_worker_ref: 'w1',
          remapped_worker_ref: 'w2',
          capability_class: 'text-generation',
        },
      ],
      geoRemapNoticeLabel: 'Using an equivalent role — price may change',
    });
    const noticeHtml = html.split('data-testid="geo-remap-notice"')[1] ?? '';
    expect(noticeHtml.toLowerCase()).not.toContain('model');
    expect(noticeHtml.toLowerCase()).not.toContain('provider');
    expect(noticeHtml.toLowerCase()).not.toContain('api key');
    expect(noticeHtml.toLowerCase()).not.toContain('gpt');
    expect(noticeHtml.toLowerCase()).not.toContain('claude');
  });
});
