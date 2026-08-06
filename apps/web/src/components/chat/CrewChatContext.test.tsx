import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CrewChatContext } from './CrewChatContext';

describe('CrewChatContext', () => {
  it('renders the selected Crew identity and consumer-safe summary', () => {
    const html = renderToStaticMarkup(
      createElement(CrewChatContext, {
        title: 'Snow Scene Short',
        crewId: 'official.snow-scene-short',
        description: 'Turns your reference into a short video.',
        ariaLabel: 'Selected Crew: Snow Scene Short',
      }),
    );

    expect(html).toContain('Snow Scene Short');
    expect(html).toContain('official.snow-scene-short');
    expect(html).toContain('Turns your reference into a short video.');
    expect(html).not.toMatch(/provider|model/i);
  });
});
