// 대본과 실제로 말한 것(받아쓰기) 비교. 브라우저에서만 계산해요(서버로 보내지 않음).
// 받아쓰기는 띄어쓰기·숫자 표기가 대본과 달라서, 글자를 고르게 맞춘 뒤 두 글자씩 겹치는 비율로 봐요.
import type { FinalText } from './audio';
import { splitScript } from './script';

const SINO: Record<string, number> = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
const SMALL: Record<string, number> = { 십: 10, 백: 100, 천: 1000 };
/** 이십 → 20, 천이백 → 1200, 삼만 → 30000 */
function sino(w: string) {
  let total = 0, part = 0, d = 0;
  for (const c of w) {
    if (SINO[c]) d = SINO[c];
    else if (SMALL[c]) { part += (d || 1) * SMALL[c]; d = 0; }
    else { total += (part + d || 1) * (c === '만' ? 1e4 : 1e8); part = 0; d = 0; }
  }
  return total + part + d;
}
const NATIVE = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];

/** 비교용 글자: 숫자 읽기·기호를 맞추고 띄어쓰기와 문장부호를 지워요. */
export function normText(s: string) {
  return s.toLowerCase()
    .replace(/(\d),(?=\d{3})/g, '$1')
    .replace(/%|프로(?![젝그세모토필덕])/g, '퍼센트')
    .replace(/(\d+)\s*만(?=\s*(?:명|원|건|개))/g, (_, n: string) => String(Number(n) * 1e4))
    .replace(/(?<![\d일이삼사오육칠팔구십백천만억])[일이삼사오육칠팔구십백천만억]+(?=\s*(?:퍼센트|명|년|월|분기|개월|원|건))/g, (w) => String(sino(w)))
    .replace(/(?<!\d)(10|[1-9])(?=\s*(?:배|가지|번|개(?!월)|달|명|시간|단계))/g, (n) => NATIVE[Number(n)])
    .replace(/[^0-9a-z가-힣.]/g, '')
    .replace(/\.(?!\d)|(?<!\d)\./g, '');
}

const grams = (s: string) => {
  const m = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) ?? 0) + 1); }
  return m;
};
/** want 의 두 글자 묶음 중 got 에 들어 있는 비율(0~1) */
function contain(want: Map<string, number>, got: string) {
  const have = grams(got);
  let hit = 0, all = 0;
  for (const [g, n] of want) { all += n; hit += Math.min(n, have.get(g) ?? 0); }
  return all ? hit / all : 0;
}
/** 목표 문장을 얼마나 그대로 말했는지(0~100) */
export function sayScore(target: string, said: string) {
  const t = normText(target);
  return t.length < 2 ? 0 : Math.round(contain(grams(t), normText(said)) * 100);
}

export type MatchRow = {
  i: number; text: string;
  /** said = 거의 그대로, changed = 바꿔 말함, missed = 말하지 않음 */
  status: 'said' | 'changed' | 'missed';
  /** 말한 시각(초). missed 면 null */
  t: number | null;
  /** 바꿔 말하면서 빠진 숫자 */
  lost: string[];
};
export type ScriptMatch = {
  rows: MatchRow[];
  /** 분량 기준으로 말한 비율(바꿔 말한 문장 포함) */
  saidPct: number;
  /** 끝부분을 통째로 말하지 않았으면 그 첫 문장 번호(중간에 멈춤) */
  stoppedAt: number | null;
};

const SAID = 0.62, CHANGED = 0.36;
const numbersIn = (s: string) => s.match(/\d[\d.,]*\s*(?:%|[가-힣]{1,2}(?:\s?(?:원|명|건|개))?)?/g) ?? [];

export function matchScript(script: string, finals: FinalText[]): ScriptMatch | null {
  const sents = splitScript(script).map((s) => ({ i: s.i, text: s.text, n: normText(s.text) })).filter((s) => s.n.length >= 4);
  let said = '';
  const segs: { at: number; len: number; t0: number; t: number }[] = [];
  for (const f of finals) {
    const n = normText(f.text);
    if (n) { segs.push({ at: said.length, len: n.length, t0: f.t0, t: f.t }); said += n; }
  }
  if (!sents.length || said.length < 15) return null;
  const timeAt = (pos: number) => {
    const s = [...segs].reverse().find((x) => x.at <= pos) ?? segs[0];
    return s.t0 + (s.t - s.t0) * Math.min(1, (pos - s.at) / s.len);
  };

  let cursor = 0;
  const rows: MatchRow[] = sents.map((s) => {
    const want = grams(s.n);
    const len = Math.round(s.n.length * 1.15) + 2, step = Math.max(1, Math.floor(s.n.length / 8));
    const cand: { p: number; v: number }[] = [];
    for (let p = 0; p === 0 || p + s.n.length * 0.5 < said.length; p += step) cand.push({ p, v: contain(want, said.slice(p, p + len)) });
    const top = Math.max(...cand.map((c) => c.v));
    // 비슷한 문장이 여러 번 나오면 대본 순서에 가장 가까운 자리로
    const best = cand.filter((c) => c.v >= top - 0.05).sort((a, b) => Math.abs(a.p - cursor) - Math.abs(b.p - cursor))[0];
    const short = s.n.length < 9;
    const status = best.v >= (short ? 0.75 : SAID) ? 'said' : !short && best.v >= CHANGED ? 'changed' : 'missed';
    if (status === 'missed') return { i: s.i, text: s.text, status, t: null, lost: [] };
    cursor = best.p + s.n.length;
    const near = said.slice(Math.max(0, best.p - 12), best.p + len + 12);
    return { i: s.i, text: s.text, status, t: timeAt(best.p), lost: numbersIn(s.text).map((x) => x.trim()).filter((x) => !near.includes(normText(x))) };
  });

  const size = (r: MatchRow) => normText(r.text).length;
  const total = rows.reduce((a, r) => a + size(r), 0);
  let tail = rows.length;
  while (tail > 0 && rows[tail - 1].status === 'missed') tail--;
  return {
    rows,
    saidPct: Math.round((rows.reduce((a, r) => a + (r.status === 'missed' ? 0 : size(r)), 0) / total) * 100),
    stoppedAt: tail > 0 && rows.length - tail >= 2 ? tail : null,
  };
}
