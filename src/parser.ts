import type { Game } from './types';

const clean = (s: string) => s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/&#39;/g, "'").replace(/&quot;/g, ' ').replace(/\s+/g, ' ').trim();
const esc = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase();

export function parseGames(html: string, season: string): Game[] {
  const out: Game[] = [];
  // The official page renders each match as a link/card. Keep the card boundary
  // deliberately broad so minor CSS changes do not break extraction.
  const cards = [...html.matchAll(/<li\b[^>]*>([\s\S]*?game_schedule_list_detail_sche_date[\s\S]*?)<\/li>/gi)];
  for (const card of cards) {
    const block = card[1];
    const link = block.match(/<a\b[^>]*href=["']([^"']*\/c\/game\/\d+\/\d+\.html)["']/i);
    const href = link ? (link[1].startsWith('http') ? link[1] : `https://www.gamba-osaka.net${link[1]}`) : undefined;
    const text = clean(block);
    const meta = clean(block.match(/<div[^>]*class=["'][^"']*game_schedule_list_sub["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || '');
    const date = text.match(/(20\d{2})[./年-](\d{1,2})[./月-](\d{1,2})|(?<!\d)(\d{1,2})[./月](\d{1,2})/);
    const time = text.match(/\b([01]?\d|2[0-3]):[0-5]\d\b/)?.[0];
    const side = meta.includes('HOME') ? 'HOME' : meta.includes('AWAY') ? 'AWAY' : 'UNKNOWN';
    const comp = meta.match(/(明治安田[^ ]*J1[^ ]*|Jリーグ[^ ]*ルヴァン[^ ]*|天皇杯|AFC[^ ]*|ACL[^ ]*)/)?.[1] || '公式戦';
    const round = meta.match(/(第\d+節|\bMD\d+\b|\d+回戦|ラウンド\d+)/)?.[1];
    // The opponent name lives in its own element; take it from there. Searching
    // the whole flattened card text lets the capture run past the name into the
    // ticket-sales block that follows (e.g. "ポートFC 試合情報 FC1次先行販売 2026").
    const team = clean(block.match(/<div[^>]*class=["'][^"']*game_schedule_list_detail_team["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || '');
    const versus = team.replace(/^vs\.?\s*/i, '').trim()
      || text.match(/(?:vs\.?|VS\.?|対戦)\s*([\p{L}\p{N}ー・＆&\-]{2,30})/u)?.[1]?.trim();
    const venue = text.match(/＠\s*([^ ]{2,30})/)?.[1];
    if (!date && !versus) continue;
    const dateIso = date ? (date[1] ? `${date[1]}-${date[2].padStart(2,'0')}-${date[3].padStart(2,'0')}` : `${season.slice(0,2) === '26' ? '2026' : '20'+season.slice(0,2)}-${date[4].padStart(2,'0')}-${date[5].padStart(2,'0')}`) : undefined;
    // Official match detail links are the best stable identity. Fall back to
    // competition/round/date only when a card has no detail link.
    const detailId = href?.match(/\/game\/[^/?#]+(?:\/[^/?#]+)*/i)?.[0];
    const key = detailId ? `${season}:${detailId}` : [season, esc(comp), esc(round || ''), dateIso || 'tbd', side].join(':');
    if (!out.some(g => g.uid === key)) out.push({uid: `${key}@gamba-calendar`, season, competition: comp, round, date: dateIso, time, opponent: versus, venue, homeAway: side as Game['homeAway'], url: href});
  }
  return out;
}
