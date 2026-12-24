// 말한 내용 AI 코칭: 결과 모양, 인용·숫자 확인, 요청. 서버는 /api/rehearsal/coach(하네스는 rehearsalHarness.ts).
import type { FinalText } from './audio';
import { normText } from './scriptMatch';

export type TalkFix = {
  title: string; why: string;
  /** 실제로 말한 부분(받아쓰기 그대로). 없으면 빈 문자열 */
  quote: string;
  /** 그 말을 한 시각(초) */
  t: number | null;
  /** 이렇게 말해 보세요 */
  rewrite: string;
  /** 어떻게 연습할지 */
  how: string;
};
export type TalkCoach = {
  verdict: string;
  goal: 'yes' | 'partly' | 'no';
  goalNote: string;
  keep: { quote: string; t: number | null; why: string }[];
  fixes: TalkFix[];
  /** 청중이 판단하려면 필요한데 나오지 않은 내용 */
  missing: { what: string; say: string }[];
  questions: { q: string; why: string; answer: string }[];
  /** 지난번 목표를 이번에 지켰는지(지난 목표가 있을 때만) */
  followUp: { result: 'done' | 'partly' | 'not' | 'none'; note: string };
  /** 다음 리허설에서 딱 하나 */
  next: { goal: string; check: string };
};

export const TALK_MAX_CHARS = 15000;
/** 이보다 짧으면 코칭할 내용이 없어요 */
export const TALK_MIN_CHARS = 60;
export type TalkReq = {
  rehearsalId: string;
  segments: { t: number; text: string }[];
  script: string; purposeId: string; purposeName: string; topic: string; keyMessage: string; outcome: string;
  targetSec: number; durationSec: number; aid: string; posture: string;
  /** 화면에서 잰 값 요약(말 빠르기·시선 등) */
  measured: string[];
  /** 대본에 있었는데 말하지 않은 문장 */
  missed: string[];
  prevGoal: string;
};
export type TalkAccess = { state: 'ok' } | { state: 'plan' } | { state: 'off'; reason: string };

export const talkChars = (finals: { text: string }[]) => finals.reduce((n, f) => n + f.text.length, 0);

/** 인용이 받아쓰기에 실제로 있는지 보고 그 시각을 찾아요. 없으면 null */
export function locate(quote: string, segs: { t: number; text: string }[]): number | null {
  const q = normText(quote);
  if (q.length < 4) return null;
  let all = '';
  const at: { p: number; t: number }[] = [];
  for (const s of segs) { at.push({ p: all.length, t: s.t }); all += normText(s.text); }
  const p = all.indexOf(q);
  if (p < 0) return null;
  return [...at].reverse().find((x) => x.p <= p)!.t;
}

/** 발표자가 말하거나 적지 않은 숫자는 "[숫자]"로 비워요(AI 가 성과를 지어내지 못하게). */
export function maskNumbers(text: string, source: string) {
  const src = normText(source);
  return text.replace(/\d[\d,]*(?:\.\d+)?\s*(?:%|퍼센트|억|만|천|배|명|원|건|년|개월|개|점|위)(?:\s?(?:원|명|건|개))?/g, (m) => {
    const n = normText(m);
    return src.includes(n) ? m : m.replace(/\d[\d,]*(?:\.\d+)?/, '[숫자]');
  });
}

/** 모델이 준 결과에서 근거 없는 인용과 숫자를 걷어 내요. */
export function groundCoach(raw: TalkCoach, segs: { t: number; text: string }[], known: string): TalkCoach {
  const src = `${segs.map((s) => s.text).join(' ')} ${known}`;
  const mask = (s: string) => maskNumbers(s, src);
  return {
    ...raw,
    keep: raw.keep.map((k) => ({ ...k, t: locate(k.quote, segs) })).filter((k) => k.t !== null).slice(0, 2),
    fixes: raw.fixes.map((f) => {
      const t = f.quote ? locate(f.quote, segs) : null;
      return { ...f, t, quote: t === null ? '' : f.quote, rewrite: mask(f.rewrite) };
    }).filter((f) => f.rewrite || f.how).slice(0, 3),
    missing: raw.missing.map((m) => ({ ...m, say: mask(m.say) })).slice(0, 3),
    questions: raw.questions.map((q) => ({ ...q, answer: mask(q.answer) })).slice(0, 3),
  };
}

export const toSegments = (finals: FinalText[]) => finals.map((f) => ({ t: Math.round(f.t0 * 10) / 10, text: f.text }));

async function call<T>(init?: RequestInit): Promise<T> {
  const res = await fetch('/api/rehearsal/coach', init);
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || '요청을 처리하지 못했어요.');
  return data;
}
export const getTalkAccess = () => call<TalkAccess>({ cache: 'no-store' });
export const requestTalkCoach = (body: TalkReq) =>
  call<TalkCoach>({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
