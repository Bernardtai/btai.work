import type { MockUserCrew } from '../../state/myCrewsStore';

export type PartitionedMyCrews = {
  favorites: MockUserCrew[];
  regular: MockUserCrew[];
};

/** Stable split: favorites first (by favoritedAt desc), regular without duplicates. */
export function partitionMyCrewsByFavorite(crews: MockUserCrew[]): PartitionedMyCrews {
  const favorites = crews
    .filter((crew) => Boolean(crew.isFavorite))
    .slice()
    .sort((a, b) => {
      const aTs = a.favoritedAt ?? '';
      const bTs = b.favoritedAt ?? '';
      return bTs.localeCompare(aTs);
    });
  const favoriteIds = new Set(favorites.map((c) => c.id));
  const regular = crews.filter((crew) => !favoriteIds.has(crew.id));
  return { favorites, regular };
}
