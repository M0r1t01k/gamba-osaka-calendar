import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { refresh } from '../src/index';
import { toIcs } from '../src/ics';
import { parseGames } from '../src/parser';
import type { Game } from '../src/types';

function card(date: string, { time = '19:00', opponent = '大田ハナシチズン', comp = 'AFCチャンピオンズリーグElite MD8', side = 'HOME', alternate = '', link = '' } = {}) {
  return `<li><div class="game_schedule_list_sub"><p>${comp}</p><p>${side}</p></div>
  <div class="game_schedule_list_detail_sche_date">${date}</div>
  <div class="game_schedule_list_detail_sche_time">${time}</div>
  ${alternate ? `<div class="game_schedule_list_detail_sche_or">or</div><div class="game_schedule_list_detail_sche_date">${alternate}</div>` : ''}
  <div class="game_schedule_list_detail_team"><div>vs. ${opponent}</div></div>
  ${link ? `<a href="${link}">試合情報</a>` : ''}
  <div class="game_schedule_list_ticket"><p>2026.10.10(土)10:00 ～</p></div></li>`;
}

describe('2026/27 calendar regression', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([['12.31(木)', '2026-12-31'], ['1.1(金)', '2027-01-01'], ['6.6(日)', '2027-06-06'],
    ['7.24(金)', '2026-07-24'], ['2028年2月16日', '2028-02-16']])('reads %s as %s', (input, date) => {
    expect(parseGames(card(input), '2627')[0].date).toBe(date);
  });

  it('uses a single calendar year for the 2026 special season', () => {
    expect(parseGames(card('2.16(月)'), '2026')[0].date).toBe('2026-02-16');
  });

  it('reads the actual Daejeon match format and emits 19:00 JST', () => {
    const games = parseGames('<li>unrelated</li>' + card('<span>2.16</span>(火)', { link: '/gameinfo/index/no/1096/' }), '2627');
    expect(games[0]).toMatchObject({ date: '2027-02-16', time: '19:00', url: 'https://www.gamba-osaka.net/gameinfo/index/no/1096/' });
    expect(toIcs(games)).toContain('DTSTART:20270216T100000Z\r\n');
    expect(toIcs(games)).not.toContain('20260216');
  });

  it('does not publish a two-date derby; later date/link changes keep the same identity', () => {
    const opts = { time: '', opponent: 'セレッソ大阪', comp: '明治安田J1リーグ 第21節', side: 'AWAY' };
    const pending = parseGames(card('2.13(土)', { ...opts, alternate: '2.14(日)' }), '2627')[0];
    const dated = parseGames(card('2.14(日)', opts), '2627')[0];
    const confirmed = parseGames(card('2.14(日)', { ...opts, time: '14:00', link: '/gameinfo/index/no/1234/' }), '2627')[0];
    expect(pending.date).toBeUndefined();
    expect(toIcs([pending])).not.toContain('BEGIN:VEVENT');
    expect(dated.status).toBe('TENTATIVE');
    expect(toIcs([dated])).toContain('DTSTART;VALUE=DATE:20270214\r\n');
    expect(toIcs([dated])).not.toContain('100000Z');
    expect(confirmed.uid).toBe(pending.uid);
    expect(confirmed.status).toBe('CONFIRMED');
  });

  it('corrects the existing published event through the worker while keeping its UID', async () => {
    const uid = '2627:afcチャンピオンズリーグelite:md8:2026-02-16:HOME@gamba-calendar';
    const previous: Game = {
      uid, season: '2627', competition: 'AFCチャンピオンズリーグElite', round: 'MD8', date: '2026-02-16',
      time: '19:00', opponent: '大田ハナシチズン', homeAway: 'HOME',
    };
    const kv = new Map([['games', JSON.stringify([previous])]]);
    const env = { CALENDAR: { get: async (k: string) => kv.get(k) ?? null, put: async (k: string, v: string) => { kv.set(k, v); } } as unknown as KVNamespace };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(card('2.16(火)', { link: '/gameinfo/index/no/1096/' }))));
    await refresh(env);
    await refresh(env);
    const res = await worker.fetch(new Request('https://example.test/calendar.ics'), env);
    expect(res.headers.get('content-type')).toContain('text/calendar');
    const ics = await res.text();
    expect(ics).toContain('UID:' + uid + '\r\n');
    expect(ics).toContain('SEQUENCE:1\r\n');
    expect(ics).toContain('DTSTART:20270216T100000Z\r\n');
  });

  it('does not overwrite cached data on an empty scrape', async () => {
    const put = vi.fn();
    const env = { CALENDAR: { put } as unknown as KVNamespace };
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html></html>')));
    await expect(refresh(env)).rejects.toThrow('no dated games');
    expect(put).not.toHaveBeenCalled();
  });
});
