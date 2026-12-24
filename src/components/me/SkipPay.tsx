'use client';
import { useEffect, useState } from 'react';

type Result = { plan?: string; periodEnd?: string; orderId?: string; amount?: number; paymentKey?: string };

/** 테스트 기간용: 결제 없이 넘어가기. 서버가 열어 둔 때만 보여요(/api/payments/skip). */
export function SkipPay({ body, onDone }: { body: { plan: string } | { product: string }; onDone: (r: Result) => void | Promise<void> }) {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    fetch('/api/payments/skip').then((r) => r.json()).then((d: { ok?: boolean }) => { if (live) setOn(!!d.ok); }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!on) return null;
  const go = async () => {
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/payments/skip', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = (await r.json().catch(() => ({}))) as Result & { error?: string };
      if (!r.ok) throw new Error(d.error ?? '넘어가지 못했어요.');
      await onDone(d);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <p className="skip-pay">
      <button type="button" disabled={busy} onClick={go}>{busy ? '넘어가는 중…' : '테스트: 결제 없이 넘어가기'}</button>
      {err && <span role="alert">{err}</span>}
    </p>
  );
}
