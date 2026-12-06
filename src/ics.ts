import type { Game } from './types';

const escapeText = (s: string) => s.replace(/[\\;,]/g, m => '\\' + m).replace(/\r?\n/g, '\\n');
const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z/, 'Z');

export function toIcs(games: Game[], now = new Date()): string {
  const body = games.flatMap(g => {
    // No date means multiple candidates or unknown, not a real event.
    if (!g.date) return [];
    const lines = [
      'BEGIN:VEVENT',
      'UID:' + g.uid,
      'DTSTAMP:' + stamp(now),
      'SEQUENCE:' + (g.sequence || 0),
      'STATUS:' + (g.status || (g.time ? 'CONFIRMED' : 'TENTATIVE')),
      'SUMMARY:' + escapeText('ガンバ大阪 ' + (g.homeAway === 'AWAY' ? '@' : 'vs') + ' ' + (g.opponent || '対戦相手未定')),
      'DESCRIPTION:' + escapeText([g.competition, g.round, g.homeAway, g.url].filter(Boolean).join(' / ')),
    ];
    if (g.time) {
      // UTC keeps the intended JST kickoff without requiring a VTIMEZONE block.
      lines.push('DTSTART:' + stamp(new Date(g.date + 'T' + g.time + ':00+09:00')), 'DURATION:PT2H');
    } else {
      lines.push('DTSTART;VALUE=DATE:' + g.date.replace(/-/g, ''), 'DURATION:P1D');
    }
    if (g.venue) lines.push('LOCATION:' + escapeText(g.venue));
    return [...lines, 'END:VEVENT'];
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gamba Osaka Calendar//JP',
    'CALSCALE:GREGORIAN', 'X-WR-CALNAME:ガンバ大阪 試合日程', ...body, 'END:VCALENDAR', ''].join('\r\n');
}
