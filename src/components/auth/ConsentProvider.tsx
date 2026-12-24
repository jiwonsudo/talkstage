'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from './AuthProvider';
import { useToast } from '@/components/ui/Toast';
import { getSupabase } from '@/lib/supabase/client';
import { LEGAL_READY, MIN_AGE, TRANSFERS, hasTerms, hasTransfer, readConsent, termsNow, withTransfer, type Consent, type TransferKind } from '@/lib/legal';

type Ctx = {
  has: (kind: TransferKind) => boolean;
  /** 이미 동의했으면 바로 true. 아니면 동의 창을 띄우고, 동의하면 계정에 남긴 뒤 true */
  ensure: (kind: TransferKind) => Promise<boolean>;
  withdraw: (kind: TransferKind) => Promise<void>;
};
const C = createContext<Ctx>({ has: () => false, ensure: async () => false, withdraw: async () => {} });
export const useConsent = () => useContext(C);

/** 다른 탭에서 바꾼 동의를 덮어쓰지 않게, 저장 직전에 서버 기록을 다시 읽어요. */
async function saveConsent(change: (c: Consent) => Consent) {
  const sb = getSupabase();
  const { data } = (await sb?.auth.getUser()) ?? { data: { user: null } };
  if (!sb || !data.user) throw new Error('로그인이 필요해요.');
  const { error } = await sb.auth.updateUser({ data: { consent: change(readConsent(data.user)) } });
  if (error) throw new Error('동의를 저장하지 못했어요. 다시 시도해 주세요.');
}

export function TransferTable({ kind }: { kind: TransferKind }) {
  const t = TRANSFERS[kind];
  const rows = [['받는 곳', `${t.to} (${t.contact})`], ['나라', t.country], ['항목', t.items], ['시기·방법', t.how], ['목적', t.purpose], ['보관 기간', t.keep], ['거부할 때', t.refuse]];
  return <table className="consent-tbl"><tbody>{rows.map(([h, d]) => <tr key={h}><th scope="row">{h}</th><td>{d}</td></tr>)}</tbody></table>;
}

/** 약관을 읽거나 계정을 지우러 갈 수 있게, 이 화면들에서는 약관 동의 창을 띄우지 않아요. */
const FREE = ['/terms', '/privacy', '/me/account', '/auth/reset'];

export function ConsentProvider({ children }: { children: React.ReactNode }) {
  const { user, ready, refresh, signOut } = useAuth();
  const toast = useToast();
  const path = usePathname();
  const [ask, setAsk] = useState<TransferKind | null>(null);
  const [closing, setClosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [age, setAge] = useState(false);
  const [terms, setTerms] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const gateRef = useRef<HTMLDialogElement>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);
  const consent = user?.consent;

  const has = useCallback((k: TransferKind) => !!consent && hasTransfer(consent, k), [consent]);
  const ensure = useCallback((k: TransferKind) => {
    if (has(k)) return Promise.resolve(true);
    if (!user) { toast('로그인한 뒤에 켤 수 있어요.'); return Promise.resolve(false); }
    resolver.current?.(false);
    setErr(''); setClosing(false); setAsk(k);
    return new Promise<boolean>((res) => { resolver.current = res; });
  }, [has, user, toast]);
  const withdraw = useCallback(async (k: TransferKind) => { await saveConsent((c) => withTransfer(c, k, false)); await refresh(); }, [refresh]);

  useEffect(() => { const d = ref.current; if (ask && d && !d.open) { d.showModal(); d.focus(); } }, [ask]);
  const done = (v: boolean) => {
    resolver.current?.(v); resolver.current = null;
    setClosing(true);
    setTimeout(() => { ref.current?.close(); setClosing(false); setAsk(null); }, 200);
  };
  const agree = async () => {
    if (!ask) return;
    setBusy(true); setErr('');
    try { await saveConsent((c) => withTransfer(c, ask, true)); await refresh(); done(true); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  const gate = LEGAL_READY && ready && !!consent && !hasTerms(consent) && !FREE.includes(path);
  useEffect(() => {
    const d = gateRef.current;
    if (gate && d && !d.open) { d.showModal(); d.focus(); } else if (!gate && d?.open) d.close();
  }, [gate]);
  const accept = async () => {
    setBusy(true); setErr('');
    try { await saveConsent((c) => ({ ...c, terms: termsNow() })); await refresh(); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <C.Provider value={{ has, ensure, withdraw }}>
      {children}
      <dialog ref={ref} className={`cfm consent-dlg${closing ? ' closing' : ''}`} tabIndex={-1} aria-labelledby="trTitle"
        onCancel={(e) => { e.preventDefault(); if (!busy) done(false); }} onClick={(e) => { if (e.target === e.currentTarget && !busy) done(false); }}>
        {ask && (
          <div className="cfm-box">
            <h2 id="trTitle">{TRANSFERS[ask].title}에 필요한 동의</h2>
            <p className="cfm-body">아래 정보를 해외 회사로 보내요. 동의는 선택이고, 계정 관리에서 언제든 거둘 수 있어요.</p>
            <TransferTable kind={ask} />
            {err && <p className="cfm-err" role="alert">{err}</p>}
            <div className="cfm-act">
              <button type="button" className="btn-plain" disabled={busy} onClick={() => done(false)}>동의하지 않기</button>
              <button type="button" className="btn-fill" disabled={busy} onClick={agree}>{busy ? '저장하는 중…' : '동의하기'}</button>
            </div>
          </div>
        )}
      </dialog>
      <dialog ref={gateRef} className="cfm consent-dlg" tabIndex={-1} aria-labelledby="gtTitle" onCancel={(e) => e.preventDefault()}>
        {gate && (
          <div className="cfm-box">
            <h2 id="gtTitle">시작하기 전에 확인해 주세요</h2>
            <TermsChecks age={age} terms={terms} onAge={setAge} onTerms={setTerms} />
            {err && <p className="cfm-err" role="alert">{err}</p>}
            <div className="cfm-act">
              <button type="button" className="btn-plain" disabled={busy} onClick={() => signOut()}>로그아웃</button>
              <button type="button" className="btn-fill" disabled={busy || !age || !terms} onClick={accept}>{busy ? '저장하는 중…' : '시작하기'}</button>
            </div>
            <p className="consent-out">쓰지 않으려면 <Link href="/me/account" className="link-btn">계정 삭제</Link>에서 정보를 바로 지울 수 있어요.</p>
          </div>
        )}
      </dialog>
    </C.Provider>
  );
}

/** 가입 창과 첫 로그인 창이 같이 쓰는 필수 확인 */
export function TermsChecks({ age, terms, onAge, onTerms, disabled }: { age: boolean; terms: boolean; onAge: (v: boolean) => void; onTerms: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="terms-checks">
      <label className="consent-check"><input type="checkbox" checked={age} disabled={disabled} onChange={(e) => onAge(e.target.checked)} /><span>만 {MIN_AGE}세 이상이에요 <em className="req">필수</em></span></label>
      <label className="consent-check"><input type="checkbox" checked={terms} disabled={disabled} onChange={(e) => onTerms(e.target.checked)} /><span><Link href="/terms" target="_blank">이용약관</Link>에 동의해요 <em className="req">필수</em></span></label>
      <p>개인정보를 어떻게 다루는지는 <Link href="/privacy" target="_blank">개인정보처리방침</Link>에 있어요.</p>
    </div>
  );
}
