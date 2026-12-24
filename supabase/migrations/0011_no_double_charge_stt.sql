-- 0011: ① 구독 이중 결제 막기 ② 리허설 크레딧 이중 차감 막기 ③ 서버 음성 인식 하루 사용량
-- 0009 다음에 실행하세요. 여러 번 실행해도 안전해요.

-- ── ① 결과를 모르는 결제(ready)가 남아 있으면 새 주문을 만들지 않아요 ──
create or replace function public.sub_new_payment(p_uid uuid, p_plan text, p_kind text)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.subscriptions;
  price int := public.plan_price(p_plan);
  amt int;
  oid text := 'tss_' || replace(gen_random_uuid()::text, '-', '');
  left_frac numeric;
begin
  if price is null then raise exception 'NO_SUCH_PLAN' using errcode = '22023'; end if;
  -- 첫 결제는 구독 행이 아직 없어서 프로필 행을 잠가요(동시에 두 번 눌러도 주문은 하나).
  perform 1 from public.profiles where id = p_uid for update;
  if exists (select 1 from public.subscription_payments where user_id = p_uid and status = 'ready') then
    raise exception 'PAYMENT_PENDING' using errcode = 'P0001';
  end if;
  select * into s from public.subscriptions where user_id = p_uid for update;
  amt := price;
  if p_kind = 'upgrade' then
    if not found or s.status not in ('active', 'canceled') or s.period_end <= now() or public.plan_price(s.plan) >= price then
      raise exception 'NOT_AN_UPGRADE' using errcode = '22023';
    end if;
    left_frac := least(1, extract(epoch from (s.period_end - now())) / extract(epoch from (s.period_end - (s.period_end - interval '1 month'))));
    amt := greatest(100, price - floor(public.plan_price(s.plan) * left_frac)::int);
  elsif p_kind = 'start' then
    if found and s.status in ('active', 'canceled') and s.period_end > now() then raise exception 'ALREADY_SUBSCRIBED' using errcode = '22023'; end if;
  elsif p_kind = 'renew' then
    -- 방금 다른 요청이 이미 연장했으면 또 결제하지 않아요
    if not found or s.period_end > now() then raise exception 'ALREADY_SUBSCRIBED' using errcode = '22023'; end if;
  else
    raise exception 'BAD_KIND' using errcode = '22023';
  end if;
  insert into public.subscription_payments (id, user_id, plan, kind, amount) values (oid, p_uid, p_plan, p_kind, amt);
  return json_build_object('orderId', oid, 'amount', amt, 'orderName', 'Talkstage ' || p_plan || ' 월 요금제');
end;
$$;

-- 결과를 모르는 결제 목록. p_uid 가 null 이면 전체(매일 도는 작업용)
create or replace function public.sub_open_payments(p_uid uuid)
returns setof json language sql stable security definer set search_path = '' as $$
  select json_build_object('orderId', id, 'userId', user_id, 'plan', plan, 'amount', amount,
    'ageSec', extract(epoch from (now() - created_at))::int)
  from public.subscription_payments
  where status = 'ready' and (p_uid is null or user_id = p_uid)
  order by created_at limit 200;
$$;

-- 토스에 결제가 없는 것으로 확인된 주문을 닫아요(카드 거절이 아니라서 실패 횟수는 세지 않아요).
create or replace function public.sub_payment_drop(p_order_id text)
returns void language sql volatile security definer set search_path = '' as $$
  update public.subscription_payments set status = 'failed', error = '결제되지 않은 주문' where id = p_order_id and status = 'ready';
$$;

revoke all on function public.sub_new_payment(uuid, text, text) from public, anon, authenticated;
revoke all on function public.sub_open_payments(uuid) from public, anon, authenticated;
revoke all on function public.sub_payment_drop(text) from public, anon, authenticated;
grant execute on function public.sub_new_payment(uuid, text, text) to service_role;
grant execute on function public.sub_open_payments(uuid) to service_role;
grant execute on function public.sub_payment_drop(text) to service_role;

-- ── ② 리허설 번호(p_id)를 앱이 정해요. 같은 번호로 다시 오면 저장된 기록을 돌려주고 크레딧은 안 빼요 ──
-- 인자 수가 달라 예전 함수는 지워요(p_id 는 생략할 수 있어서 예전 앱도 그대로 동작해요).
drop function if exists public.record_rehearsal(text, text, text, int, jsonb, text, int);
drop function if exists public.record_rehearsal(text, text, text, int, jsonb, text, int, text);
create or replace function public.record_rehearsal(
  p_purpose_id text, p_posture text, p_topic text, p_overall int,
  p_scores jsonb, p_focus text, p_duration_sec int, p_mode text default 'full', p_id uuid default null
)
returns public.rehearsals language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cost constant int := 12;
  v_plan text;
  v_used int;
  v_source text;
  v_row public.rehearsals;
begin
  if uid is null then raise exception 'NOT_SIGNED_IN' using errcode = '28000'; end if;
  if coalesce(p_mode, 'full') not in ('full', 'voice') then raise exception 'BAD_MODE' using errcode = '22023'; end if;
  -- 같은 사용자의 동시 요청이 둘 다 통과하지 않도록 프로필 행을 잠가요.
  select plan into v_plan from public.profiles where id = uid for update;
  if not found then raise exception 'NO_PROFILE' using errcode = 'P0002'; end if;
  -- 응답을 놓치고 다시 보낸 요청: 이미 저장했으면 그대로 돌려줘요(크레딧 확인보다 먼저).
  if p_id is not null then
    select * into v_row from public.rehearsals where id = p_id and user_id = uid;
    if found then return v_row; end if;
  end if;
  -- 20초 미만이거나 점수가 없으면 리허설로 치지 않아요(앱도 같은 조건으로 막아요).
  if coalesce(p_duration_sec, 0) < 20 or p_overall is null then
    raise exception 'NOT_A_REHEARSAL' using errcode = '22023';
  end if;
  select coalesce(sum(amount), 0) into v_used from public.credit_ledger
    where user_id = uid and source = 'monthly' and created_at >= public.credit_month_start();
  if public.plan_credits(v_plan) - v_used >= cost then v_source := 'monthly';
  elsif public.bonus_left(uid) >= cost then v_source := 'bonus';
  else raise exception 'NO_CREDITS' using errcode = 'P0001', hint = 'credits';
  end if;

  insert into public.rehearsals (id, user_id, purpose_id, posture, topic, overall, scores, focus, duration_sec, mode)
  values (coalesce(p_id, gen_random_uuid()), uid, p_purpose_id, p_posture, nullif(left(p_topic, 200), ''), p_overall, coalesce(p_scores, '{}'::jsonb), p_focus, p_duration_sec, coalesce(p_mode, 'full'))
  returning * into v_row;
  insert into public.credit_ledger (user_id, amount, reason, rehearsal_id, source) values (uid, cost, 'rehearsal', v_row.id, v_source);
  return v_row;
end;
$$;
revoke all on function public.record_rehearsal(text, text, text, int, jsonb, text, int, text, uuid) from public, anon;
grant execute on function public.record_rehearsal(text, text, text, int, jsonb, text, int, text, uuid) to authenticated;

-- ── ③ 서버 음성 인식: 하루에 쓴 초만 남겨요(음성·글은 저장하지 않아요) ──
create table if not exists public.stt_uses (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  sec int not null default 0,
  primary key (user_id, day)
);
alter table public.stt_uses enable row level security;
revoke all on public.stt_uses from anon, authenticated;

-- p_sec 만큼 쓰고 true, 하루 한도를 넘으면 false. 인식에 실패하면 음수로 불러 돌려놔요.
create or replace function public.stt_use(p_uid uuid, p_sec int, p_limit int)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  d date := (now() at time zone 'Asia/Seoul')::date;
  v int;
begin
  insert into public.stt_uses (user_id, day) values (p_uid, d) on conflict do nothing;
  select sec into v from public.stt_uses where user_id = p_uid and day = d for update;
  if p_sec > 0 and v + p_sec > p_limit then return false; end if;
  update public.stt_uses set sec = greatest(0, v + p_sec) where user_id = p_uid and day = d;
  return true;
end;
$$;
revoke all on function public.stt_use(uuid, int, int) from public, anon, authenticated;
grant execute on function public.stt_use(uuid, int, int) to service_role;

notify pgrst, 'reload schema';
