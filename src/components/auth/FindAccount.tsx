'use client';
import { useEffect, useState } from 'react';
import { isEmail, sendReset } from '@/lib/auth/recovery';
import { loadLast } from '@/lib/auth/lastLogin';

const SOCIAL = { kakao: '카카오', google: 'Google' } as const;

/**
 * 로그인 창 안의 비밀번호 찾기(pw)·이메일 찾기(id).
 * 전화번호 같은 확인 수단을 받지 않아서 이름만으로 이메일을 보여 주면 남의 계정이 드러나요.
 * 그래서 이메일 찾기는 이 기기의 로그인 기록 + "짐작 가는 주소로 메일을 보내 보고 온 곳이 내 계정" 방식이에요.
 */
export function FindAccount({ closeBtn, view, email, onView, onBack }: { closeBtn: React.ReactNode; view: 'pw' | 'id'; email: string; onView: (v: 'pw' | 'id') => void; onBack: () => void }) {
  const id = view === 'id';
  const [last] = useState(loadLast);
  const [n, setN] = useState(1);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState<string[] | null>(null);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!wait) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function send(list: string[]) {
    setErr(''); setBusy(true);
    try {
      for (const e of list) await sendReset(e);
      setSent(list); setWait(60);
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  }
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const list = [...new Set(new FormData(e.currentTarget).getAll('email').map((v) => String(v).trim().toLowerCase()).filter(Boolean))];
    if (!list.length || !list.every(isEmail)) { setErr('이메일 형식을 확인해 주세요.'); return; }
    void send(list);
  }

  return (
    <form onSubmit={submit} noValidate>
      {closeBtn}
      <button type="button" className="link-btn find-back" onClick={onBack}>← 로그인으로</button>
      <h2 id="authTitle"><span key={view + !!sent} className="swap-in">{sent ? '메일함을 확인해 주세요' : id ? '이메일 찾기' : '비밀번호 찾기'}</span></h2>
      {sent ? (
        <>
          <p className="auth-sub find-sub">
            {id
              ? <>가입된 주소에만 메일을 보냈어요. <b>메일이 온 주소가 가입한 이메일</b>이에요. 비밀번호가 기억나면 그 이메일로 바로 로그인하면 돼요.</>
              : <><b>{sent[0]}</b>로 가입한 계정이 있으면 메일이 가요. 메일의 링크를 누르면 새 비밀번호를 정할 수 있어요.</>}
          </p>
          <p className="soc-note">메일이 안 보이면 스팸함도 확인해 주세요. 몇 분이 지나도 없으면 다른 이메일이나 카카오·Google로 가입했을 수 있어요.</p>
          <p className="auth-err" role="alert">{err}</p>
          <button type="button" className="btn-fill btn-block" onClick={onBack}>로그인으로 돌아가기</button>
          <button type="button" className="link-btn find-more" disabled={wait > 0 || busy} onClick={() => void send(sent)}>{wait > 0 ? `${wait}초 뒤에 다시 보낼 수 있어요` : '메일 다시 보내기'}</button>
          <button type="button" className="link-btn find-more" onClick={() => setSent(null)}>다른 이메일로 해 보기</button>
        </>
      ) : (
        <>
          <p className="auth-sub find-sub">{id ? '가입했을 것 같은 이메일을 적어 주세요. 가입된 주소에만 메일이 가서 어느 이메일인지 알 수 있어요.' : '가입한 이메일로 새 비밀번호를 정하는 링크를 보내 드려요.'}</p>
          {id && last?.email && (
            <div className="recent-acct">
              <small>이 기기에서 마지막으로 로그인한 계정</small>
              <div>
                <span className="avatar" aria-hidden="true">{(last.name || last.email).slice(0, 1).toUpperCase()}</span>
                <span className="recent-t"><b>{last.email}</b><span>{last.method === 'email' ? '이메일로 로그인' : `${SOCIAL[last.method]}로 로그인`}</span></span>
                <button type="button" className="link-btn" onClick={onBack}>로그인</button>
              </div>
            </div>
          )}
          {Array.from({ length: id ? n : 1 }, (_, i) => (
            <label key={view + i} className="field"><span>이메일{id && n > 1 ? ` ${i + 1}` : ''}</span><input name="email" type="email" autoComplete="email" placeholder="name@example.com" defaultValue={id ? '' : email} /></label>
          ))}
          {id && n < 3 && <button type="button" className="link-btn find-more" onClick={() => setN(n + 1)}>이메일 하나 더 적기</button>}
          <p className="auth-err" role="alert">{err}</p>
          <button type="submit" className="btn-fill btn-block" disabled={busy}>{busy ? '보내는 중…' : id ? '확인 메일 보내기' : '재설정 링크 보내기'}</button>
          <p className="soc-note">카카오나 Google로 시작했다면 비밀번호가 따로 없어요. 로그인 화면에서 그 버튼을 눌러 주세요.</p>
          {!id && <button type="button" className="link-btn find-more" onClick={() => { setErr(''); onView('id'); }}>가입한 이메일이 기억나지 않아요</button>}
        </>
      )}
    </form>
  );
}
