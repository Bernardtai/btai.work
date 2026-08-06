import type { AuthUser } from '../hooks/useAuth';

export function userDisplayName(user: AuthUser): string {
  if (user.display_name?.trim()) return user.display_name.trim();
  const local = user.email.split('@')[0];
  return local || user.email;
}

export function userAvatarSeed(user: AuthUser): string {
  return user.id || user.email;
}

export function truncateNavLabel(name: string, max = 10): string {
  if (name.length <= max) return name;
  return `${name.slice(0, max - 1)}…`;
}
