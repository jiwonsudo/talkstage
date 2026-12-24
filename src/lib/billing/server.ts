import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * 토스페이먼츠 자동결제(빌링) 서버 전용 도우미. 라우트 핸들러에서만 써요.
 * 자동결제는 결제위젯 키가 아니라 "API 개별 연동 키"(test_ck / test_sk)를 써요.
 */
const API = 'https://api.tosspayments.com/v1';

export const billingSecret = () => process.env.TOSS_BILLING_SECRET_KEY ?? '';

type TossError = { code?: string; message?: string };

/** 토스가 분명히 거절한 요청(카드 거절 등). 이것만 '결제 실패'로 봐요. */
export class TossRejected extends Error { code: string; constructor(message: string, code: string) { super(message); this.code = code; } }
/** 결제됐는지 아직 모르는 상태(응답 지연·연결 끊김·토스 오류). 새로 결제하면 안 돼요. */
export class PaymentPending extends Error { constructor() { super('결제 결과를 확인하고 있어요. 다시 결제되지 않으니 10분쯤 뒤에 다시 눌러 주세요.'); } }

async function toss<T>(path: string, init: { method: 'GET' | 'POST' | 'DELETE'; body?: unknown; idem?: string }): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: init.method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${billingSecret()}:`).toString('base64')}`,
      'Content-Type': 'application/json',
      ...(init.idem ? { 'Idempotency-Key': init.idem } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(60_000), // 토스 권장: 자동결제 승인은 60초 이상 기다리기
  });
  const data = (await res.json().catch(() => ({}))) as T & TossError;
  if (!res.ok) {
    const msg = data.message ?? `토스 요청 실패(${res.status})`;
    // 5xx·처리 중(409)·잠시 막힘(408·429)·코드 없는 응답은 결제됐을 수도 있어서 거절로 보지 않아요
    if (res.status < 500 && ![408, 409, 429].includes(res.status) && data.code) throw new TossRejected(msg, data.code);
    throw new Error(msg);
  }
  return data;
}

/** 카드 등록창에서 받은 authKey 로 빌링키 발급 */
export async function issueBillingKey(authKey: string, customerKey: string) {
  const b = await toss<{ billingKey: string; card?: { number?: string; issuerCode?: string; cardType?: string } }>(
    '/billing/authorizations/issue', { method: 'POST', body: { authKey, customerKey } });
  // 토스가 가려서 주는 번호(예: 53651234****789*)를 4자리씩 끊어서 보여 줘요
  const num = b.card?.number?.replace(/[^0-9*]/g, '').match(/.{1,4}/g)?.join(' ');
  return { billingKey: b.billingKey, label: num ? `카드 ${num}` : '등록된 카드' };
}

/** 빌링키로 결제. 같은 주문번호로 다시 보내도 한 번만 결제되게 멱등 키를 붙여요. */
export async function chargeBilling(p: { billingKey: string; customerKey: string; orderId: string; amount: number; orderName: string; email?: string; name?: string }) {
  const r = await toss<{ status?: string; totalAmount?: number; paymentKey?: string }>(`/billing/${encodeURIComponent(p.billingKey)}`, {
    method: 'POST',
    idem: `bill-${p.orderId}`,
    body: { customerKey: p.customerKey, orderId: p.orderId, amount: p.amount, orderName: p.orderName, customerEmail: p.email, customerName: p.name },
  });
  if (r.status !== 'DONE' || r.totalAmount !== p.amount || !r.paymentKey) throw new Error('결제가 완료되지 않았어요.');
  return { paymentKey: r.paymentKey };
}

/** 빌링키 삭제(계정 삭제 때). 실패해도 계정 삭제는 계속해요. */
export async function deleteBillingKey(billingKey: string) {
  await toss(`/billing/${encodeURIComponent(billingKey)}`, { method: 'DELETE' });
}

type Paid = { plan: string; periodEnd: string; already: boolean };
type Open = { orderId: string; userId: string; plan: string; amount: number; ageSec: number };
type Found = { status?: string; totalAmount?: number; paymentKey?: string };

/** 주문번호로 토스에 물어봐요. paid = 결제됨 · none = 결제되지 않음 · unknown = 아직 모름 */
export async function findPayment(orderId: string, amount: number): Promise<{ state: 'paid'; paymentKey: string } | { state: 'none' | 'unknown' }> {
  try {
    const p = await toss<Found>(`/payments/orders/${encodeURIComponent(orderId)}`, { method: 'GET' });
    if (p.status === 'DONE' && p.totalAmount === amount && p.paymentKey) return { state: 'paid', paymentKey: p.paymentKey };
    return { state: ['ABORTED', 'EXPIRED', 'CANCELED'].includes(p.status ?? '') ? 'none' : 'unknown' };
  } catch (e) {
    return { state: e instanceof TossRejected && e.code === 'NOT_FOUND_PAYMENT' ? 'none' : 'unknown' };
  }
}

export async function markPaid(admin: SupabaseClient, orderId: string, paymentKey: string, amount: number): Promise<Paid> {
  const { data, error } = await admin.rpc('sub_payment_paid', { p_order_id: orderId, p_payment_key: paymentKey, p_amount: amount });
  if (error) {
    // 주문이 ready 로 남아서 다음 요청이나 매일 도는 작업이 다시 반영해요
    console.error('sub_payment_paid failed', orderId, error.message);
    throw new Error('결제는 됐지만 요금제 반영이 늦어지고 있어요. 다시 결제되지 않으니 잠시 뒤 다시 눌러 주세요.');
  }
  return data as Paid;
}

/**
 * 결과를 모르고 남은 결제를 토스에서 확인해 정리해요(uid 가 null 이면 전체). 결제된 게 있으면 마지막 것을 돌려줘요.
 * 방금(10분 안) 보낸 결제는 토스에 아직 안 보일 수 있어서 닫지 않아요.
 */
export async function settleOpen(admin: SupabaseClient, uid: string | null): Promise<Paid | null> {
  const { data, error } = await admin.rpc('sub_open_payments', { p_uid: uid });
  if (error) { console.error('sub_open_payments', error.message); throw new Error('결제 준비가 아직 끝나지 않았어요(DB).'); }
  let paid: Paid | null = null;
  for (const o of (data ?? []) as Open[]) {
    const f = await findPayment(o.orderId, o.amount);
    if (f.state === 'paid') {
      try { paid = await markPaid(admin, o.orderId, f.paymentKey, o.amount); } catch (e) { if (uid) throw e; }
    } else if (f.state === 'none' && o.ageSec > 600) await admin.rpc('sub_payment_drop', { p_order_id: o.orderId });
    else if (o.ageSec > 86_400) console.error('payment unresolved', o.orderId);
  }
  return paid;
}

/**
 * 남은 결제 확인 → 주문 만들기(금액은 DB) → 토스 결제 → 성공이면 구독 반영, 분명한 거절이면 실패 기록.
 * 결과를 모르면 주문을 ready 로 남기고 PaymentPending 을 던져요. ready 가 있는 동안은 DB 가 새 주문을 막아서 두 번 결제되지 않아요.
 */
export async function payPlan(admin: SupabaseClient, p: { uid: string; plan: string; kind: 'start' | 'upgrade' | 'renew'; billingKey: string; customerKey: string; email?: string; name?: string }): Promise<Paid> {
  const before = await settleOpen(admin, p.uid);
  if (before) {
    if (before.plan === p.plan) return { ...before, already: true };
    throw new Error(`앞서 결제한 ${before.plan} 요금제가 방금 적용됐어요. 새로 고침해서 확인해 주세요.`);
  }
  const { data: o, error: oe } = await admin.rpc('sub_new_payment', { p_uid: p.uid, p_plan: p.plan, p_kind: p.kind });
  if (oe?.message === 'PAYMENT_PENDING') throw new PaymentPending();
  if (oe) throw new Error(oe.message === 'ALREADY_SUBSCRIBED' ? '이미 이 요금제를 쓰고 있어요.' : oe.message === 'NOT_AN_UPGRADE' ? '지금 요금제보다 높은 요금제만 바로 바꿀 수 있어요.' : '주문을 만들지 못했어요.');
  const order = o as { orderId: string; amount: number; orderName: string };
  let paymentKey: string;
  try {
    ({ paymentKey } = await chargeBilling({ billingKey: p.billingKey, customerKey: p.customerKey, orderId: order.orderId, amount: order.amount, orderName: order.orderName, email: p.email, name: p.name }));
  } catch (e) {
    if (e instanceof TossRejected) {
      await admin.rpc('sub_payment_failed', { p_order_id: order.orderId, p_error: e.message });
      throw e;
    }
    console.error('payment result unknown', order.orderId, (e as Error).message);
    const f = await findPayment(order.orderId, order.amount);
    if (f.state !== 'paid') throw new PaymentPending();
    paymentKey = f.paymentKey;
  }
  return markPaid(admin, order.orderId, paymentKey, order.amount);
}
