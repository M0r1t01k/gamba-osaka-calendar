import type { Game } from './types';

const clean = (s: string) => s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/&#39;/g, "'").replace(/&quot;/g, ' ').replace(/\s+/g, ' ').trim();
const esc = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase();

// Stable even when a provisional card later gains an official detail link.
export function matchKey(g: Game): string {
  return [g.season, esc(g.competition), g.round ? esc(g.round) : esc(g.opponent || ''), g.homeAway].join(':');
}

function sectionTexts(block: string, name: string): string[] {
  const re = new RegExp('<div[^>]*class=["\'][^"\']*\\b' + name + '\\b[^"\']*["\'][^>]*>([\\s\\S]*?)<\\/div>', 'gi');
  return [...block.matchAll(re)].map(m => clean(m[1]).normalize('NFKC'));
}

function parseDate(text: string, season: string): string | undefined {
  const m = /^(?:(20\d{2})\s*[./年-]\s*)?(\d{1,2})\s*[./月-]\s*(\d{1,2})(?!\d)/.exec(text);
  if (!m) return;
  const month = Number(m[2]), day = Number(m[3]);
  // 2627 is the 2026/27 season (July–December 2026, January–June 2027).
  // 2026 is also a separate single-year competition on the official site.
  const seasonYears = /^(\d{2})(\d{2})$/.exec(season);
  const start = seasonYears ? 2000 + Number(seasonYears[1]) : NaN;
  const end = seasonYears ? 2000 + Number(seasonYears[2]) : NaN;
  const year = m[1] ? Number(m[1])
    : /^20\d{2}$/.test(season) ? Number(season)
    : end === start + 1 ? (month >= 7 ? start : end) : NaN;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return;
  return date.toISOString().slice(0, 10);
}

export function parseGames(html: string, season: string): Game[] {
  const out: Game[] = [];
  for (const card of html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
    const block = card[1];
    const dateTexts = sectionTexts(block, 'game_schedule_list_detail_sche_date');
    if (!dateTexts.length) continue;
    const link = block.match(/<a\b[^>]*href=["']((?:https?:\/\/www\.gamba-osaka\.net)?\/(?:c\/game\/\d+\/\d+\.html|gameinfo\/index\/no\/\d+\/?))["']/i);
    const url = link ? new URL(link[1], 'https://www.gamba-osaka.net').href : undefined;
    const meta = sectionTexts(block, 'game_schedule_list_sub')[0] || '';
    const homeAway = meta.includes('HOME') ? 'HOME' : meta.includes('AWAY') ? 'AWAY' : 'UNKNOWN';
    const competition = meta.match(/(明治安田[^ ]*J1[^ ]*|Jリーグ[^ ]*ルヴァン[^ ]*|天皇杯|AFC[^ ]*|ACL[^ ]*)/)?.[1] || '公式戦';
    const round = meta.match(/(第\d+節|\bMD\d+\b|\d+回戦|ラウンド\d+)/)?.[1];
    const team = sectionTexts(block, 'game_schedule_list_detail_team')[0] || '';
    const opponent = team.replace(/^vs\.?\s*/i, '').trim()
      || clean(block).match(/(?:vs\.?|VS\.?|対戦)\s*([\p{L}\p{N}ー・＆&\-]{2,30})/u)?.[1]?.trim();
    const venueText = sectionTexts(block, 'game_schedule_list_detail_sche_sta')[0] || clean(block).match(/＠\s*([^ ]{2,30})/)?.[1];
    const venue = venueText?.replace(/^[@＠]\s*/, '');
    // Multiple alternatives (including the club's “or” element) are not one date.
    const date = dateTexts.length === 1 && !block.includes('game_schedule_list_detail_sche_or')
      && !/(?:\bor\b|又は|または|もしくは|[〜～~]|[・／]\s*\d+\s*[./月])/.test(dateTexts[0]) ? parseDate(dateTexts[0], season) : undefined;
    const time = date ? sectionTexts(block, 'game_schedule_list_detail_sche_time')[0]?.match(/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/)?.[0].padStart(5, '0') : undefined;
    if (!date && !opponent) continue;
    const game: Game = { uid: '', season, competition, round, date, time, opponent, venue, homeAway, url, status: date && time ? 'CONFIRMED' : 'TENTATIVE' };
    const identity = [matchKey(game), round && opponent ? esc(opponent) : ''].filter(Boolean).join(':');
    game.uid = `${identity}@gamba-calendar`;
    if (!out.some(g => g.uid === game.uid)) out.push(game);
  }
  return out;
}
