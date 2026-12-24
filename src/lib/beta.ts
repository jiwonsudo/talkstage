/**
 * 결제를 열었는지. 기본은 닫힘(무료 베타): 토스 테스트 키로는 누구나 돈을 안 내고 유료 요금제를 받을 수 있어서예요.
 * 정식 출시 때 사업자 정보·환불 규정을 갖추고 실결제 키를 넣은 뒤 NEXT_PUBLIC_PAYMENTS_OPEN=on 으로 열어요.
 * 화면만이 아니라 결제 API(confirm·start)와 정기결제 cron 도 이 값을 봐요.
 */
export const PAYMENTS_OPEN = process.env.NEXT_PUBLIC_PAYMENTS_OPEN === 'on';
export const PAY_CLOSED = '베타 기간에는 결제를 받지 않아요.';
