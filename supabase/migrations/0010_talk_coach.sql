-- 0010: 말한 내용 AI 코칭(리허설 리포트). 리허설 크레딧에 포함돼서 따로 차감하지 않아요.
-- 리허설 하나에 최대 3번(응답을 놓쳤을 때 다시 받을 수 있게). 받아쓴 말·대본·코칭 내용은 저장하지 않고 횟수만 남겨요.
-- 모든 함수는 서버(secret key = service_role) 전용이에요. 여러 번 실행해도 안전해요.

create table if not exists public.talk_coach_uses (
  rehearsal_id uuid primary key references public.rehearsals (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  uses int not null default 0,
  claimed_at timestamptz -- 요청 중(동시에 두 번 못 쓰게)
);
alter table public.talk_coach_uses enable row level security;
revoke all on public.talk_coach_uses from anon, authenticated;

-- 'ok' = 시작해도 됨 · 'busy' = 요청 중 · 'used' = 횟수를 다 씀 · 'none' = 본인 리허설이 아니거나 7일이 지남
create or replace function public.talk_coach_claim(p_uid uuid, p_rehearsal uuid)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  r public.talk_coach_uses;
begin
  if not exists (select 1 from public.rehearsals
                 where id = p_rehearsal and user_id = p_uid and created_at > now() - interval '7 days') then
    return 'none';
  end if;
  insert into public.talk_coach_uses (rehearsal_id, user_id) values (p_rehearsal, p_uid) on conflict (rehearsal_id) do nothing;
  select * into r from public.talk_coach_uses where rehearsal_id = p_rehearsal for update;
  if r.uses >= 3 then return 'used'; end if;
  if r.claimed_at is not null and r.claimed_at > now() - interval '4 minutes' then return 'busy'; end if;
  update public.talk_coach_uses set claimed_at = now() where rehearsal_id = p_rehearsal;
  return 'ok';
end;
$$;

create or replace function public.talk_coach_finish(p_uid uuid, p_rehearsal uuid, p_ok boolean)
returns void language sql volatile security definer set search_path = '' as $$
  update public.talk_coach_uses set claimed_at = null, uses = uses + case when p_ok then 1 else 0 end
  where rehearsal_id = p_rehearsal and user_id = p_uid;
$$;

revoke all on function public.talk_coach_claim(uuid, uuid) from public, anon, authenticated;
revoke all on function public.talk_coach_finish(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.talk_coach_claim(uuid, uuid) to service_role;
grant execute on function public.talk_coach_finish(uuid, uuid, boolean) to service_role;
