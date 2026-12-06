import { matchKey } from './parser';
import type { Game } from './types';

const signature = (g: Game) =>
  JSON.stringify([g.date, g.time, g.venue, g.opponent, g.url, g.status || 'CONFIRMED']);

// Preserve previously published UIDs on the first refresh and on later edits.
// Fall back only when a round/side match is unambiguous on both sides.
export function keepPublishedUids(games: Game[], previous: Game[]): Game[] {
  const used = new Set<string>();
  return games.map(g => {
    const candidates = previous.filter(p => p.uid && !used.has(p.uid) && p.season === g.season);
    const exact = candidates.filter(p => p.uid === g.uid || (g.url && p.url === g.url));
    const matching = candidates.filter(p => matchKey(p) === matchKey(g));
    const opponents = matching.filter(p => p.opponent && p.opponent === g.opponent);
    const old = exact.length === 1 ? exact[0] : opponents.length === 1 ? opponents[0]
      : matching.length === 1 && games.filter(x => matchKey(x) === matchKey(g)).length === 1 ? matching[0] : undefined;
    if (!old) return g;
    used.add(old.uid);
    return { ...g, uid: old.uid, sequence: (old.sequence || 0) + Number(signature(old) !== signature(g)) };
  });
}
