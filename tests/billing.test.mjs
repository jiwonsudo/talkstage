import test from 'node:test';
import assert from 'node:assert/strict';
import { PaymentPending, TossRejected, payPlan } from '../src/lib/billing/server.ts';

// DB 와 토스를 흉내 내요. charge: 결제 요청에 어떻게 답할지, late: 응답은 놓쳤지만 실제로는 결제됨
function world({ charge, visible = true }) {
  const w = { orders: [], charges: 0, toss: {}, charge, visible };
  globalThis.fetch = async (url, init) => {
    const json = (status, b) => new Response(JSON.stringify(b), { status });
    if (init.method === 'GET') {
      const id = url.split('/').pop(), p = w.toss[id];
      return p && w.visible ? json(200, p) : json(404, { code: 'NOT_FOUND_PAYMENT', message: '없음' });
    }
    const b = JSON.parse(init.body), done = { status: 'DONE', totalAmount: b.amount, paymentKey: `pk_${b.orderId}` };
    if (w.charge === 'reject') return json(403, { code: 'REJECT_CARD_PAYMENT', message: '한도 초과' });
    if (w.charge === 'lost') throw new Error('timeout');
    w.charges++; w.toss[b.orderId] = done;
    if (w.charge === 'late') throw new Error('timeout');
    if (w.charge === '500') return json(500, { code: 'FAILED_INTERNAL', message: '오류' });
    return json(200, done);
  };
  w.admin = { rpc: async (fn, a) => {
    const o = w.orders.find((x) => x.orderId === a.p_order_id);
    if (fn === 'sub_open_payments') return { data: w.orders.filter((x) => x.status === 'ready') };
    if (fn === 'sub_new_payment') {
      if (w.orders.some((x) => x.status === 'ready')) return { error: { message: 'PAYMENT_PENDING' } };
      const n = { orderId: `o${w.orders.length}`, plan: a.p_plan, amount: 4900, orderName: 'x', status: 'ready', ageSec: 5 };
      w.orders.push(n); return { data: n };
    }
    if (fn === 'sub_payment_paid') { o.status = 'paid'; return { data: { plan: o.plan, periodEnd: 'x', already: false } }; }
    o.status = 'failed'; return {};
  } };
  w.pay = () => payPlan(w.admin, { uid: 'u', plan: 'Spotlight', kind: 'start', billingKey: 'b', customerKey: 'c' });
  return w;
}

test('응답을 놓쳐도 토스에서 결제를 찾아 한 번만 결제해요', async () => {
  for (const charge of ['late', '500']) {
    const w = world({ charge });
    assert.equal((await w.pay()).plan, 'Spotlight');
    assert.equal(w.charges, 1);
    assert.equal(w.orders[0].status, 'paid');
  }
});
test('결과를 모르면 다시 눌러도 새로 결제하지 않고, 나중에 확인되면 반영해요', async () => {
  const w = world({ charge: 'late', visible: false });
  await assert.rejects(w.pay(), PaymentPending);
  await assert.rejects(w.pay(), PaymentPending);
  assert.equal(w.orders.length, 1);
  w.visible = true;
  assert.equal((await w.pay()).already, true);
  assert.equal(w.charges, 1);
});
test('토스에 없는 오래된 주문은 닫고 새로 결제해요', async () => {
  const w = world({ charge: 'lost' });
  await assert.rejects(w.pay(), PaymentPending);
  w.orders[0].ageSec = 700; w.charge = 'ok';
  await w.pay();
  assert.deepEqual(w.orders.map((o) => o.status), ['failed', 'paid']);
  assert.equal(w.charges, 1);
});
test('카드 거절은 바로 실패로 적고 다시 결제할 수 있어요', async () => {
  const w = world({ charge: 'reject' });
  await assert.rejects(w.pay(), TossRejected);
  w.charge = 'ok';
  await w.pay();
  assert.equal(w.charges, 1);
});
