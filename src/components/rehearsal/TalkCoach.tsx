'use client';
import { useConsent } from '@/components/auth/ConsentProvider';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Transcriber, type FinalText } from '@/lib/coach/audio';
import { getTalkAccess, requestTalkCoach, talkChars, TALK_MAX_CHARS, TALK_MIN_CHARS, type TalkAccess, type TalkCoach as Coach, type TalkReq } from '@/lib/coach/rehearsalCoach';
import { sayScore, type ScriptMatch } from '@/lib/coach/scriptMatch';
import { fmtTime } from '@/lib/scenarios';

const GOAL = { yes: ['is-good', '이대로 가도 좋아요'], partly: ['is-mid', '조금만 더 고쳐요'], no: ['is-low', '아직 부족해요'] } as const;
const FOLLOW = { done: '지난 목표를 지켰어요', partly: '지난 목표를 일부 지켰어요', not: '지난 목표는 다시 해 봐요', none: '' } as const;
const Tag = () => <i className="ai-tag">AI</i>;
type Seek = ((t: number) => void) | null;
const At = ({ t, seek }: { t: number | null; seek: Seek }) => t === null ? null
  : seek ? <button type="button" className="tchip" onClick={() => seek(t)}>{fmtTime(t)}</button> : <span className="tchip is-off">{fmtTime(t)}</span>;

/** 고친 문장을 그 자리에서 소리 내어 말해 보고, 얼마나 그대로 말했는지 확인해요(크레딧 안 씀). [ ] 빈칸은 비교에서 빼요. */
export function SayIt({ line }: { line: string }) {
  const tr = useRef<Transcriber | null>(null);
  const [can] = useState(() => new Transcriber().supported);
  const [st, setSt] = useState<{ s: 'idle' | 'on' | 'wait' } | { s: 'done'; score: number; heard: string; sec: number } | { s: 'err'; msg: string }>({ s: 'idle' });
  const from = useRef(0);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; void tr.current?.stop(); }; }, []);
  if (!can) return null;
  const start = () => {
    const x = new Transcriber('ko-KR');
    tr.current = x;
    from.current = performance.now();
    setSt(x.start(performance.now()) ? { s: 'on' } : { s: 'err', msg: '받아쓰기를 시작하지 못했어요.' });
  };
  const stop = async () => {
    const x = tr.current;
    if (!x) return;
    const sec = Math.round((performance.now() - from.current) / 1000);
    setSt({ s: 'wait' });
    const res = await x.stop();
    tr.current = null;
    if (!alive.current) return;
    const heard = res.finals.map((f) => f.text).join(' ').trim();
    if (!heard) setSt({ s: 'err', msg: res.error ?? '말소리를 알아듣지 못했어요. 마이크를 확인하고 다시 말해 보세요.' });
    else setSt({ s: 'done', heard, sec, score: sayScore(line.replace(/\[[^\]]*\]|\([^)]*\)/g, ' '), heard) });
  };
  return (
    <div className="say">
      {st.s === 'on'
        ? <button type="button" className="btn-ghost sm say-on" onClick={stop}>다 말했어요</button>
        : <button type="button" className="btn-ghost sm" disabled={st.s === 'wait'} onClick={start}>{st.s === 'wait' ? '확인하는 중…' : st.s === 'idle' ? '지금 말해 보기' : '다시 말해 보기'}</button>}
      <span role="status">
        {st.s === 'idle' && '녹화 없이 이 문장만 연습해요. 크레딧은 들지 않아요.'}
        {st.s === 'on' && '듣고 있어요. 문장을 소리 내어 말해 주세요.'}
        {st.s === 'err' && st.msg}
        {st.s === 'done' && <><b className={st.score >= 80 ? 'is-good' : st.score >= 50 ? 'is-mid' : 'is-low'}>{st.score}% 일치</b> · {st.sec}초 · “{st.heard}”</>}
      </span>
    </div>
  );
}

/** 리포트의 "말한 내용 코칭"(유료, 리허설 크레딧에 포함). 버튼을 누르기 전에는 받아쓴 말을 보내지 않아요. */
export function TalkCoach({ coach, finals, req, seek, onCoach }: { coach: Coach | null; finals: FinalText[]; req: TalkReq; seek: Seek; onCoach: (c: Coach) => void }) {
  const chars = talkChars(finals);
  const enough = chars >= TALK_MIN_CHARS && chars <= TALK_MAX_CHARS;
  const [access, setAccess] = useState<TalkAccess | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (coach || !enough) return;
    let live = true;
    getTalkAccess().then((a) => { if (live) setAccess(a); }).catch((e: Error) => { if (live) setAccess({ state: 'off', reason: e.message }); });
    return () => { live = false; };
  }, [coach, enough]);
  const { ensure } = useConsent();
  const run = async () => {
    if (!(await ensure('anthropic'))) return;
    setBusy(true); setErr('');
    try { onCoach(await requestTalkCoach(req)); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <section className="r-sec talk">
      <div><h2>말한 내용 코칭</h2><p className="sec-lead talk-lead">{coach ? '실제로 한 말을 원하는 결과 기준으로 짚었어요. 고친 문장은 바로 말해 볼 수 있어요.' : '실제로 한 말에서 고칠 문장, 빠진 내용, 나올 만한 질문을 찾아요.'}</p></div>
      {!coach && (
        !enough ? <p className="empty-note">{chars > TALK_MAX_CHARS ? '받아쓴 말이 15,000자를 넘어서 코칭할 수 없어요.' : '받아쓴 말이 없거나 너무 짧아서 내용은 코칭할 수 없어요. 녹화 화면에서 음성 받아쓰기를 켜고 다시 녹화하면 받을 수 있어요.'}</p>
          : !access ? <p className="empty-note">불러오는 중…</p>
            : access.state === 'off' ? <p className="empty-note">{access.reason}</p>
              : access.state === 'plan' ? (
                <div className="talk-gate"><p>말한 내용 AI 코칭은 <b>Spotlight 요금제부터</b> 리허설마다 받을 수 있어요. 크레딧은 더 들지 않아요.</p><Link className="btn-ghost" href="/me/plan?pick=Spotlight">요금제 보기</Link></div>
              ) : busy ? <p className="sc-ai-wait" role="status"><span className="spin" aria-hidden="true" />한 말을 처음부터 읽고 있어요. 보통 20~40초 걸려요.</p> : (
                <div className="talk-gate">
                  <p>받아쓴 말과 대본을 AI(Anthropic Claude)로 보내 코칭해요. 영상과 음성은 보내지 않고, 보낸 글은 Talkstage 서버에 저장하지 않아요. 크레딧은 더 들지 않아요.</p>
                  <button type="button" className="btn" onClick={run}>내용 코칭 받기</button>
                </div>
              )
      )}
      {err && <p className="sc-err" role="alert">{err}</p>}
      {coach && <Result c={coach} seek={seek} />}
    </section>
  );
}

function Result({ c, seek }: { c: Coach; seek: Seek }) {
  const [cls, label] = GOAL[c.goal];
  return (
    <div className="talk-out">
      <div className="talk-top">
        <span className={`talk-goal ${cls}`}>{label}</span>
        <p className="sc-ai-verdict"><Tag />{c.verdict}</p>
        <p className="talk-sub">{c.goalNote}</p>
        {c.followUp.result !== 'none' && <p className="talk-follow"><b>{FOLLOW[c.followUp.result]}</b> {c.followUp.note}</p>}
      </div>
      {c.keep.length > 0 && <><h3 className="ai-h">그대로 두세요</h3>
        <ul className="talk-keep">{c.keep.map((k, i) => <li key={i}><q>{k.quote}</q> <At t={k.t} seek={seek} /><p>{k.why}</p></li>)}</ul></>}
      {c.fixes.length > 0 && <><h3 className="ai-h">이렇게 바꿔 말해요</h3>
        <ol className="ai-fixes">{c.fixes.map((f, i) => (
          <li key={i}>
            <b>{f.title}</b>
            <p>{f.why}</p>
            {f.quote && <p className="ai-from"><span>한 말</span>{f.quote} <At t={f.t} seek={seek} /></p>}
            {f.rewrite && <p className="ai-to"><span>이렇게</span>{f.rewrite}</p>}
            {f.how && <p>{f.how}</p>}
            {f.rewrite && <SayIt line={f.rewrite} />}
          </li>
        ))}</ol></>}
      {c.missing.length > 0 && <><h3 className="ai-h">나오지 않은 내용</h3>
        <ul className="talk-miss">{c.missing.map((m, i) => <li key={i}><b>{m.what}</b><p>{m.say}</p></li>)}</ul></>}
      {c.questions.length > 0 && <><h3 className="ai-h">나올 만한 질문 <small>답을 먼저 말해 본 뒤 열어 보세요</small></h3>
        <div className="talk-qs">{c.questions.map((q, i) => <details key={i} className="custom-box"><summary>{q.q}</summary><p className="talk-sub">{q.why}</p><p><b>답변 예시</b> {q.answer}</p></details>)}</div></>}
      <div className="talk-next"><small>다음 리허설 목표</small><b>{c.next.goal}</b><p>{c.next.check}</p></div>
      <p className="ai-charged">받아쓰기를 바탕으로 AI가 쓴 코칭이라 틀릴 수 있어요. [ ]는 직접 채울 자리예요.</p>
    </div>
  );
}

const ROW = { said: '말함', changed: '바꿔 말함', missed: '빠짐' } as const;
/** 대본과 실제로 말한 것 비교(브라우저에서 계산, 모든 요금제) */
export function ScriptCompare({ m, seek }: { m: ScriptMatch; seek: Seek }) {
  const [all, setAll] = useState(false);
  const missed = m.rows.filter((r) => r.status === 'missed').length, changed = m.rows.filter((r) => r.status === 'changed').length;
  const flagged = m.rows.filter((r) => r.status === 'missed' || r.lost.length);
  const rows = all ? m.rows : flagged;
  return (
    <section className="r-sec">
      <div><h2>대본과 비교</h2><p className="sec-lead talk-lead">대본의 {m.saidPct}%를 말했어요. 빠진 문장 {missed}개, 바꿔 말한 문장 {changed}개예요. 뜻이 통하면 바꿔 말해도 괜찮아요.</p></div>
      {m.stoppedAt !== null && <p className="talk-follow"><b>끝까지 말하지 못했어요.</b> 대본 {m.rows[m.stoppedAt].i + 1}번 문장부터는 들리지 않았어요.</p>}
      {rows.length ? <ol className="cmp-rows">{rows.map((r) => (
        <li key={r.i} data-s={r.status}><span>{r.lost.length && r.status !== 'missed' ? '숫자 빠짐' : ROW[r.status]}</span><div><p>{r.text} <At t={r.t} seek={seek} /></p>{r.lost.length > 0 && <small>말하지 않은 숫자: {r.lost.join(', ')}</small>}</div></li>
      ))}</ol> : <p className="empty-note">빠진 문장이 없어요.</p>}
      {(all || rows.length < m.rows.length) && <div><button type="button" className="btn-ghost sm" onClick={() => setAll(!all)}>{all ? '빠진 것만 보기' : `전체 ${m.rows.length}문장 보기`}</button></div>}
      <p className="sec-lead talk-lead">받아쓰기가 놓친 말은 빠진 걸로 나올 수 있어요. 확실하지 않으면 영상으로 확인해 보세요.</p>
    </section>
  );
}
