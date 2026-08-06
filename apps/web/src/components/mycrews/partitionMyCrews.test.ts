import { describe, expect, it } from 'vitest';
import { partitionMyCrewsByFavorite } from './partitionMyCrews';
import type { MockUserCrew } from '../../state/myCrewsStore';

function crew(partial: Partial<MockUserCrew> & { id: string; name: string }): MockUserCrew {
  return {
    slug: partial.id,
    desc: '',
    icon: '🎬',
    visibility: 'private',
    status: 'ready',
    steps: [],
    ...partial,
  };
}

describe('partitionMyCrewsByFavorite', () => {
  it('puts favorites first and does not duplicate in regular', () => {
    const crews = [
      crew({ id: 'a', name: 'A', isFavorite: false }),
      crew({ id: 'b', name: 'B', isFavorite: true, favoritedAt: '2026-08-01T12:00:00.000Z' }),
      crew({ id: 'c', name: 'C', isFavorite: true, favoritedAt: '2026-08-01T13:00:00.000Z' }),
    ];
    const { favorites, regular } = partitionMyCrewsByFavorite(crews);
    expect(favorites.map((c) => c.id)).toEqual(['c', 'b']);
    expect(regular.map((c) => c.id)).toEqual(['a']);
  });

  it('returns empty favorites when none favorited', () => {
    const { favorites, regular } = partitionMyCrewsByFavorite([
      crew({ id: 'a', name: 'A' }),
    ]);
    expect(favorites).toEqual([]);
    expect(regular).toHaveLength(1);
  });
});
