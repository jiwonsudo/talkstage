import { NextResponse } from 'next/server';
import { hasTransfer, readConsent } from '@/lib/legal';
import { getAdminSupabase } from '@/lib/supabase/admin';
import { currentUser } from '@/lib/coach/coachAccess';
import { STT_MAX_BYTES, STT_RATE, type SttWord } from '@/lib/coach/serverStt';

// 서버 음성 인식(ElevenLabs Scribe). 본문 = 16kHz 모노 16비트 PCM 한 조각(2분까지).
// 음성과 글은 우리 서버·DB 에 남기지 않고, 하루에 쓴 초만 세요. GET = 쓸 수 있는지.
export const maxDuration = 120;
const DAY_SEC = 2 * 60 * 60; // 한 사람이 하루에 2시간까지(비용·남용 방지)

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const key = () => process.env.ELEVENLABS_API_KEY?.trim() ?? '';

export async function GET() {
  if (!(await currentUser())) return fail('로그인이 필요해요.', 401);
  return NextResponse.json({ ok: !!key() && !!getAdminSupabase() });
}

export async function POST(req: Request) {
  const me = await currentUser();
  if (!me) return fail('로그인이 필요해요.', 401);
  if (!hasTransfer(readConsent(me.user), 'elevenlabs')) return fail('음성을 받아쓰기 회사로 보내는 데 동의해야 쓸 수 있어요.', 403);
  const admin = getAdminSupabase();
  if (!key() || !admin) return fail('서버에 음성 인식 설정이 없어요.', 501);
  if (Number(req.headers.get('content-length') ?? 0) > STT_MAX_BYTES) return fail('소리 조각이 너무 커요.', 413);
  const pcm = await req.arrayBuffer();
  if (pcm.byteLength > STT_MAX_BYTES) return fail('소리 조각이 너무 커요.', 413);
  if (pcm.byteLength < STT_RATE * 0.2 || pcm.byteLength % 2) return fail('소리를 읽지 못했어요.');

  const sec = Math.ceil(pcm.byteLength / 2 / STT_RATE);
  const spend = (n: number) => admin.rpc('stt_use', { p_uid: me.user.id, p_sec: n, p_limit: DAY_SEC });
  const { data: ok, error } = await spend(sec);
  if (error) { console.error('stt_use', error.message); return fail('음성 인식 준비가 아직 끝나지 않았어요(DB).', 501); }
  if (!ok) return fail('오늘 쓸 수 있는 받아쓰기 시간(2시간)을 다 썼어요.', 403);

  try {
    const form = new FormData();
    form.append('model_id', 'scribe_v3');
    form.append('file_format', 'pcm_s16le_16');
    form.append('language_code', 'ko');
    form.append('timestamps_granularity', 'word');
    form.append('tag_audio_events', 'false');
    form.append('no_verbatim', 'false'); // "어", "음"을 남겨야 군더더기 말을 셀 수 있어요
    form.append('numbers_format', 'digits');
    form.append('file', new Blob([pcm]), 'speech.pcm');
    const res = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': key() }, body: form, signal: AbortSignal.timeout(100_000) });
    if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
    const d = (await res.json()) as { words?: { text: string; type: string; start?: number | null; end?: number | null }[] };
    const words: SttWord[] = (d.words ?? []).filter((w) => w.type === 'word' && w.start != null && w.text.trim())
      .map((w) => ({ text: w.text.trim(), t0: w.start!, t1: w.end ?? w.start! + 0.2 }));
    return NextResponse.json({ words });
  } catch (e) {
    console.error('stt', (e as Error).message);
    await spend(-sec);
    return fail('음성 인식에 실패했어요.', 502);
  }
}
