import { NextResponse } from 'next/server';
import { getAdminSupabase } from '@/lib/supabase/admin';
import { currentUser } from '@/lib/coach/coachAccess';
import { markPaid, settleOpen } from '@/lib/billing/server';
import { isPackId } from '@/lib/plans';

/**
 * 테스트 기간에만: 토스 결제 없이 요금제·크레딧을 바로 넣어요(결제 화면의 "테스트: 결제 없이 넘어가기").
 * 토스 키가 둘 다 test_ 이고, 로그인한 계정의 인증된 이메일이 TEST_PAY_SKIP(쉼표로 여러 개)에 있을 때만 열려요.
 * 개발 서버도 같은 DB 를 써서 똑같이 막아요. 실결제 키를 넣으면 저절로 닫혀요.
 */
const testKeys = () => [process.env.TOSS_SECRET_KEY, process.env.TOSS_BILLING_SECRET_KEY].every((k) => k?.startsWith('test_'));
const allowed = (u?: { email?: string; email_confirmed_at?: string } | null) => testKeys() && !!u?.email && !!u.email_confirmed_at
  && (process.env.TEST_PAY_SKIP ?? '').split(',').map((e) => e.trim().toLowerCase()).includes(u.email.toLowerCase());
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET() {
  const me = testKeys() && process.env.TEST_PAY_SKIP ? await currentUser() : null;
  return NextResponse.json({ ok: allowed(me?.user) });
}

export async function POST(req: Request) {
  const me = await currentUser(), admin = getAdminSupabase();
  if (!me) return fail('로그인이 필요해요.', 401);
  if (!allowed(me.user)) return fail('지금은 쓸 수 없어요.', 403);
  if (!admin) return fail('서버 설정이 없어요.', 501);
  const b = (await req.json().catch(() => ({}))) as { plan?: unknown; product?: unknown };

  if (typeof b.product === 'string' && isPackId(b.product)) {
    const { data, error } = await me.supabase.rpc('create_order', { p_product: b.product });
    if (error) return fail('주문을 만들지 못했어요.', 500);
    const o = data as { orderId: string; amount: number }, paymentKey = `skip_${o.orderId}`;
    const { error: e2 } = await admin.rpc('complete_order', { p_order_id: o.orderId, p_payment_key: paymentKey, p_amount: o.amount, p_method: '테스트' });
    return e2 ? fail('크레딧을 넣지 못했어요.', 500) : NextResponse.json({ orderId: o.orderId, amount: o.amount, paymentKey });
  }
  if (b.plan !== 'Spotlight' && b.plan !== 'Headliner') return fail('고를 수 없는 상품이에요.');
  try {
    await settleOpen(admin, me.user.id);
    const { data: s } = await me.supabase.rpc('my_subscription');
    const sub = s as { status: string | null; periodEnd: string | null } | null;
    const live = (sub?.status === 'active' || sub?.status === 'canceled') && !!sub.periodEnd && new Date(sub.periodEnd) > new Date();
    const { data, error } = await admin.rpc('sub_new_payment', { p_uid: me.user.id, p_plan: b.plan, p_kind: live ? 'upgrade' : 'start' });
    if (error) return fail(error.message === 'PAYMENT_PENDING' ? '앞선 결제를 확인하고 있어요. 10분쯤 뒤에 다시 눌러 주세요.' : '지금 요금제보다 높은 요금제만 고를 수 있어요.');
    const o = data as { orderId: string; amount: number };
    return NextResponse.json(await markPaid(admin, o.orderId, `skip_${o.orderId}`, o.amount));
  } catch (e) { return fail((e as Error).message, 500); }
}
