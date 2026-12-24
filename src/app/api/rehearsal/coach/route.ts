import Anthropic from '@anthropic-ai/sdk';
import { NextResponse } from 'next/server';
import { hasTransfer, readConsent } from '@/lib/legal';
import { getAdminSupabase } from '@/lib/supabase/admin';
import { currentUser, talkAccess } from '@/lib/coach/coachAccess';
import { TALK_MAX_CHARS, TALK_MIN_CHARS, talkChars, type TalkReq } from '@/lib/coach/rehearsalCoach';
import { runTalkCoach } from '@/lib/coach/rehearsalHarness';
import { HarnessError } from '@/lib/coach/scriptHarness';
import { PURPOSE_BY_ID } from '@/lib/scenarios';

// 말한 내용 AI 코칭. GET = 쓸 수 있는지, POST = 저장된 리허설 한 번에 대한 코칭.
// 받아쓴 말과 대본은 코칭에만 쓰고 서버·DB 에 남기지 않아요. 결과는 사용자 기기에만 저장돼요.
export const maxDuration = 180;

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v: unknown, max: number) => (typeof v === 'number' && isFinite(v) ? Math.min(max, Math.max(0, v)) : 0);
const list = (v: unknown, n: number, max: number) => (Array.isArray(v) ? v.slice(0, n).map((x) => str(x, max)).filter(Boolean) : []);

export async function GET() {
  const me = await currentUser();
  if (!me) return fail('로그인이 필요해요.', 401);
  return NextResponse.json(await talkAccess(me.user.id, me.supabase));
}

export async function POST(req: Request) {
  const me = await currentUser();
  if (!me) return fail('로그인이 필요해요.', 401);
  if (!hasTransfer(readConsent(me.user), 'anthropic')) return fail('글을 AI 회사로 보내는 데 동의해야 쓸 수 있어요.', 403);
  const access = await talkAccess(me.user.id, me.supabase);
  if (access.state === 'off') return fail(access.reason, 503);
  if (access.state === 'plan') return fail('말한 내용 AI 코칭은 Spotlight 요금제부터 쓸 수 있어요.', 402);

  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const purpose = PURPOSE_BY_ID[str(b.purposeId, 40)];
  const rehearsalId = str(b.rehearsalId, 40);
  if (!purpose || !/^[0-9a-f-]{36}$/i.test(rehearsalId)) return fail('리허설 정보를 읽지 못했어요.');
  const segments = (Array.isArray(b.segments) ? b.segments.slice(0, 2000) : [])
    .map((x) => ({ t: num((x as { t?: unknown })?.t, 7200), text: str((x as { text?: unknown })?.text, 2000) })).filter((x) => x.text);
  const chars = talkChars(segments);
  if (chars < TALK_MIN_CHARS) return fail('받아쓴 말이 너무 짧아서 코칭할 수 없어요.');
  if (chars > TALK_MAX_CHARS) return fail('받아쓴 말이 너무 길어요(15,000자까지).');
  const body: TalkReq = {
    rehearsalId, segments, purposeId: purpose.id,
    script: str(b.script, TALK_MAX_CHARS), purposeName: str(b.purposeName, 60), topic: str(b.topic, 120),
    keyMessage: str(b.keyMessage, 200), outcome: str(b.outcome, 300), aid: str(b.aid, 20), posture: str(b.posture, 20),
    targetSec: num(b.targetSec, 3600) || purpose.targetSec, durationSec: num(b.durationSec, 7200),
    measured: list(b.measured, 12, 200), missed: list(b.missed, 30, 300), prevGoal: str(b.prevGoal, 200),
  };

  // 리허설 하나에 몇 번까지만(결과를 받지 못했을 때 다시 받을 수 있게). 본인 리허설인지도 DB 가 확인해요.
  const admin = getAdminSupabase()!;
  const args = { p_uid: me.user.id, p_rehearsal: rehearsalId };
  const { data: claim, error } = await admin.rpc('talk_coach_claim', args);
  if (error) { console.error('talk_coach_claim', error.message); return fail('AI 코칭 준비가 아직 끝나지 않았어요(DB).', 503); }
  if (claim === 'busy') return fail('이미 코칭을 받는 중이에요. 잠시 기다려 주세요.', 409);
  if (claim !== 'ok') return fail(claim === 'used' ? '이 리허설은 코칭을 이미 받았어요.' : '리허설 기록을 찾지 못했어요.', 403);

  const finish = (ok: boolean) => admin.rpc('talk_coach_finish', { ...args, p_ok: ok });
  try {
    const coach = await runTalkCoach(body);
    await finish(true);
    return NextResponse.json(coach);
  } catch (e) {
    await finish(false);
    if (e instanceof HarnessError) return fail(e.message, e.status);
    if (e instanceof Anthropic.RateLimitError) return fail('요청이 많아요. 잠시 뒤 다시 시도해 주세요.', 429);
    console.error('talk coach', e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e);
    return fail('AI 코칭을 받지 못했어요. 다시 시도해 주세요.', 502);
  }
}
