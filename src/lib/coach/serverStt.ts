// 서버 음성 인식(클라이언트 쪽): 아이폰·Safari·올린 영상처럼 브라우저 받아쓰기를 못 쓸 때,
// 사용자가 켰을 때만 녹화 파일에서 소리만 뽑아 2분 안쪽 조각으로 보내요(영상은 안 보내요).
import type { FinalText, SyllEvent, TranscriptResult } from './audio';
import { syllables } from './audio';

export const STT_RATE = 16000;
/** 한 조각 최대 길이(초). 16kHz·16비트라 약 3.84MB, Vercel 요청 한도(4.5MB)보다 작아요. */
export const STT_MAX_SEC = 120;
export const STT_MAX_BYTES = STT_MAX_SEC * STT_RATE * 2;
export type SttWord = { text: string; t0: number; t1: number };

/** 이 브라우저가 녹화하면서 바로 받아쓸 수 있나(Chrome 계열만. 아이폰·Safari·Firefox 는 서버로) */
export function liveSttOk() {
  const w = window as unknown as Record<string, unknown>, ua = navigator.userAgent;
  const ios = /iP(hone|ad|od)/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return !ios && !!(w.SpeechRecognition || w.webkitSpeechRecognition) && !(/Safari\//.test(ua) && !/Chrome|Chromium|Android/.test(ua));
}

/** 말 중간이 잘리지 않게, 최대 길이 앞 15초 안에서 가장 조용한 0.2초 자리를 찾아 나눠요. */
export function splitPoints(x: Float32Array, rate = STT_RATE, maxSec = STT_MAX_SEC): [number, number][] {
  const out: [number, number][] = [], max = maxSec * rate, win = Math.round(rate * 0.2);
  let a = 0;
  while (x.length - a > max) {
    let best = a + max, low = Infinity;
    for (let i = a + max - 15 * rate; i + win <= a + max; i += win >> 1) {
      let s = 0;
      for (let k = i; k < i + win; k += 4) s += x[k] * x[k];
      if (s < low) { low = s; best = i + (win >> 1); }
    }
    out.push([a, best]);
    a = best;
  }
  out.push([a, x.length]);
  return out;
}

/** 단어를 문장(문장부호·0.8초 쉼·60자)으로 묶어 브라우저 받아쓰기와 같은 모양으로 만들어요. */
export function toTranscript(words: SttWord[]): TranscriptResult {
  const finals: FinalText[] = [], events: SyllEvent[] = [];
  let cur: SttWord[] = [];
  const flush = () => {
    if (cur.length) finals.push({ t0: cur[0].t0, t: Math.max(cur[0].t0 + 0.3, cur[cur.length - 1].t1), text: cur.map((w) => w.text).join(' ') });
    cur = [];
  };
  for (const w of words) {
    const last = cur[cur.length - 1];
    if (last && (w.t0 - last.t1 > 0.8 || cur.reduce((n, c) => n + c.text.length + 1, 0) > 60)) flush();
    cur.push(w);
    // 분석은 받아쓰기가 0.6초 늦게 뜬다고 보고 당겨 써요(브라우저 기준). 여기는 실제 시각이라 그만큼 더해 둬요.
    const n = syllables(w.text);
    if (n) events.push({ t: (w.t0 + w.t1) / 2 + 0.6, n });
    if (/(^|[^.…])[.?!]$/.test(w.text)) flush(); // “어...”는 문장 끝이 아니에요
  }
  flush();
  return { finals, events, error: null, via: 'server' };
}

export async function serverSttReady(): Promise<boolean> {
  try { const r = await fetch('/api/rehearsal/transcribe'); return r.ok && !!((await r.json()) as { ok?: boolean }).ok; } catch { return false; }
}

async function send(pcm: Int16Array<ArrayBuffer>): Promise<SttWord[]> {
  for (let i = 0; ; i++) {
    let res: Response | null = null;
    try { res = await fetch('/api/rehearsal/transcribe', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: pcm }); } catch { /* 연결이 끊기면 한 번 더 */ }
    const d = res ? ((await res.json().catch(() => ({}))) as { words?: SttWord[]; error?: string }) : {};
    if (res?.ok && d.words) return d.words;
    if (i >= 1 || (res && res.status < 500 && res.status !== 429)) throw new Error(d.error ?? '음성 인식 서버에 연결하지 못했어요.');
    await new Promise((r) => setTimeout(r, 1500));
  }
}

/** 녹화·영상 파일 → 받아쓰기. 실패해도 던지지 않고 error 에 이유를 담아요(나머지 분석은 그대로 해요). */
export async function transcribeRecording(blob: Blob, durationSec: number): Promise<TranscriptResult> {
  const fail = (error: string): TranscriptResult => ({ finals: [], events: [], error, via: 'server' });
  let x: Float32Array;
  try {
    // 16kHz 로 바로 풀어서 긴 녹화도 메모리를 적게 써요
    const buf = await new OfflineAudioContext(1, 1, STT_RATE).decodeAudioData(await blob.arrayBuffer());
    x = buf.getChannelData(0);
    if (buf.numberOfChannels > 1) { const b = buf.getChannelData(1); x = x.map((v, i) => (v + b[i]) / 2); }
  } catch { return fail('이 파일에서는 소리를 읽지 못해 받아쓰지 못했어요.'); }
  // "여기까지 분석"으로 끝낸 영상은 본 데까지만 보내요
  x = x.subarray(0, Math.min(x.length, Math.ceil(durationSec * STT_RATE)));
  const parts = splitPoints(x), got: SttWord[][] = [];
  let next = 0, err = '';
  const work = async () => {
    while (next < parts.length && !err) {
      const i = next++, [a, b] = parts[i];
      if (b - a < STT_RATE * 0.2) { got[i] = []; continue; }
      const pcm = new Int16Array(b - a);
      for (let k = a; k < b; k++) pcm[k - a] = Math.max(-1, Math.min(1, x[k])) * 32767;
      try { got[i] = (await send(pcm)).map((w) => ({ ...w, t0: w.t0 + a / STT_RATE, t1: w.t1 + a / STT_RATE })); }
      catch (e) { err = (e as Error).message; }
    }
  };
  await Promise.all([work(), work()]);
  // 일부만 받아쓰면 "대본을 빠뜨렸다"처럼 틀린 코칭이 나와서, 하나라도 실패하면 받아쓰기 없이 분석해요
  return err ? fail(`받아쓰지 못했어요: ${err}`) : toTranscript(got.flat());
}
