'use client';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { useToast } from '@/components/ui/Toast';
import { finishRecovery, openRecovery } from '@/lib/auth/recovery';
import { useRouter } from '@/lib/nav';

/** 비밀번호 찾기 메일의 링크가 여는 화면. 새 비밀번호를 정해요. */
export default function ResetPassword() {
  const { openAuth } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [email, setEmail] = useState<string | null | undefined>(undefined);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    const hash = location.hash;
    // 본인 확인 값이 주소창·방문 기록에 남지 않게 바로 지워요
    history.replaceState(history.state, '', location.pathname);
    openRecovery(hash).then(setEmail, () => setEmail(null));
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget), pw = String(f.get('next') ?? '');
    if (pw.length < 8) { setErr('비밀번호는 8자 이상으로 정해 주세요.'); return; }
    if (pw !== String(f.get('again') ?? '')) { setErr('두 비밀번호가 서로 달라요.'); return; }
    setErr(''); setBusy(true);
    try {
      const signedIn = await finishRecovery(email!, pw);
      toast('비밀번호를 바꿨어요.');
      if (signedIn) router.push('/me/rehearsals');
      else { router.push('/'); openAuth({ mode: 'in', reason: '비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요.' }); }
    } catch (x) { setErr((x as Error).message); setBusy(false); }
  }

  if (email === undefined) return <div className="page reset"><p className="subtitle">링크를 확인하는 중…</p></div>;
  if (email === null) {
    return (
      <div className="page reset">
        <h1 className="title">링크를 쓸 수 없어요</h1>
        <p className="subtitle">링크가 만료됐거나 이미 한 번 쓴 링크예요. 비밀번호 찾기에서 새 링크를 받아 주세요.</p>
        <div className="next-actions"><button type="button" className="btn" onClick={() => openAuth({ find: 'pw' })}>새 링크 받기</button></div>
      </div>
    );
  }
  return (
    <div className="page reset">
      <h1 className="title">새 비밀번호를 정해 주세요</h1>
      <p className="subtitle"><b>{email}</b> 계정이에요. 바꾸면 다른 기기에서는 모두 로그아웃돼요.</p>
      <form className="hub-card" onSubmit={submit} noValidate>
        <input type="hidden" name="username" autoComplete="username" value={email} readOnly />
        <label className="field"><span>새 비밀번호 <small>(8자 이상)</small></span><input name="next" type="password" autoComplete="new-password" required /></label>
        <label className="field"><span>새 비밀번호 한 번 더</span><input name="again" type="password" autoComplete="new-password" required /></label>
        <p className="auth-err" role="alert">{err}</p>
        <button className="btn-fill" disabled={busy}>{busy ? '바꾸는 중…' : '비밀번호 바꾸고 로그인'}</button>
      </form>
    </div>
  );
}
