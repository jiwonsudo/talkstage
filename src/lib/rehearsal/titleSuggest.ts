import type { Practice } from '@/lib/data/groups';

const CHO = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
const JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅗㅏ', 'ㅗㅐ', 'ㅗㅣ', 'ㅛ', 'ㅜ', 'ㅜㅓ', 'ㅜㅔ', 'ㅜㅣ', 'ㅠ', 'ㅡ', 'ㅡㅣ', 'ㅣ'];
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄱㅅ', 'ㄴ', 'ㄴㅈ', 'ㄴㅎ', 'ㄷ', 'ㄹ', 'ㄹㄱ', 'ㄹㅁ', 'ㄹㅂ', 'ㄹㅅ', 'ㄹㅌ', 'ㄹㅍ', 'ㄹㅎ', 'ㅁ', 'ㅂ', 'ㅂㅅ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

/** 글자를 자모로 풀어요. "발표"를 치는 중간("밢")에도 찾아지게 하려고요. 띄어쓰기·대소문자는 무시해요. */
export const jamo = (s: string) => [...s.normalize('NFC').toLowerCase().replace(/\s+/g, '')].map((c) => {
  const n = c.charCodeAt(0) - 0xac00;
  return n < 0 || n > 11171 ? c : CHO[Math.floor(n / 588)] + JUNG[Math.floor((n % 588) / 28)] + JONG[n % 28];
}).join('');

export const MAX_SUGGEST = 3;

/**
 * 제목 칸 드롭다운에 보일 발표. all 은 최근에 연습한 순서.
 * 비어 있거나 이미 있는 제목 그대로면 최근 발표, 적는 중이면 그 말이 든 발표(앞부분이 같은 것 먼저).
 */
export function suggestTitles(all: Practice[], typed: string): Practice[] {
  const q = jamo(typed), t = typed.trim();
  if (!q || all.some((p) => p.title === t)) return all.filter((p) => p.title !== t).slice(0, MAX_SUGGEST);
  const hit = all.map((p) => ({ p, at: jamo(p.title).indexOf(q) })).filter((x) => x.at >= 0);
  return [...hit.filter((x) => x.at === 0), ...hit.filter((x) => x.at > 0)].slice(0, MAX_SUGGEST).map((x) => x.p);
}
