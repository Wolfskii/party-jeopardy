import { PlayerAvatar } from 'party-kit/client';
import type { PublicPlayer } from '../shared/types';

/** A player's photo or emoji, small, for chips and lists. */
export function Face({ p, size = 24 }: { p: PublicPlayer | null | undefined; size?: number }) {
  return p ? <PlayerAvatar player={p} size={size} /> : null;
}
