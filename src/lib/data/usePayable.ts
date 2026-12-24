'use client';
import { useEffect, useState } from 'react';
import { PAYMENTS_OPEN } from '@/lib/beta';

/** 결제 화면으로 보내도 되는지. 베타에는 닫혀 있고, TEST_PAY_SKIP 에 있는 테스트 계정만 열려요. */
export function usePayable() {
  const [ok, setOk] = useState(PAYMENTS_OPEN);
  useEffect(() => {
    if (PAYMENTS_OPEN) return;
    let live = true;
    fetch('/api/payments/skip').then((r) => r.json()).then((d: { ok?: boolean }) => { if (live) setOk(!!d.ok); }).catch(() => {});
    return () => { live = false; };
  }, []);
  return ok;
}
