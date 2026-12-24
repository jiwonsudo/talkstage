'use client';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabase } from '@/lib/supabase/client';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, supabaseReady } from '@/lib/supabase/config';
import { rememberEmailLogin } from './lastLogin';

// 비밀번호 찾기 전용 연결. 앱의 로그인(PKCE)은 링크를 "요청한 브라우저"에서만 열 수 있어서,
// PC 에서 요청하고 폰 메일앱에서 눌러도 되게 implicit 으로 따로 써요. 세션은 저장하지 않아요.
let client: SupabaseClient | null = null;
const rec = () => {
  if (!supabaseReady) throw new Error('로그인 서버가 아직 연결되지 않았어요.');
  return client ??= createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { flowType: 'implicit', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'ts-recovery' },
  });
};

export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

/** 재설정 메일 보내기. 가입 여부는 알려 주지 않아요(남의 이메일로 가입했는지 떠보지 못하게). */
export async function sendReset(email: string) {
  const { error } = await rec().auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/auth/reset` });
  if (!error) return;
  // "N초 뒤에 다시"는 가입된 주소에만 나와서, 이미 보낸 것으로 보고 똑같이 안내해요
  if (/security purposes|after \d+ seconds/i.test(error.message)) return;
  throw new Error(error.status === 429 || /rate limit/i.test(error.message) ? '메일을 너무 많이 보냈어요. 1시간쯤 뒤에 다시 시도해 주세요.' : '메일을 보내지 못했어요. 잠시 뒤에 다시 시도해 주세요.');
}

/** 메일 링크가 주소 뒤에 붙여 준 값으로 본인 확인. 이메일을 돌려주고, 만료됐거나 틀리면 null */
export async function openRecovery(hash: string): Promise<string | null> {
  const h = new URLSearchParams(hash.replace(/^#/, ''));
  const access_token = h.get('access_token'), refresh_token = h.get('refresh_token');
  if (h.get('type') !== 'recovery' || !access_token || !refresh_token) return null;
  const { data, error } = await rec().auth.setSession({ access_token, refresh_token });
  return error ? null : data.user?.email ?? null;
}

/** 새 비밀번호로 바꾸고, 모든 기기에서 로그아웃한 뒤 이 브라우저만 다시 로그인해요. 로그인까지 됐으면 true */
export async function finishRecovery(email: string, password: string): Promise<boolean> {
  const { error } = await rec().auth.updateUser({ password });
  if (error) {
    if (/different from the old/i.test(error.message)) throw new Error('지금 쓰는 비밀번호와 다른 비밀번호로 정해 주세요.');
    if (/weak|least|short|character/i.test(error.message)) throw new Error('너무 쉬운 비밀번호예요. 더 길거나 복잡하게 정해 주세요.');
    if (/session|jwt|expired/i.test(error.message)) throw new Error('링크가 만료됐어요. 비밀번호 찾기를 다시 해 주세요.');
    throw new Error('비밀번호를 바꾸지 못했어요. 잠시 뒤에 다시 시도해 주세요.');
  }
  await rec().auth.signOut({ scope: 'global' });
  const { error: e2 } = (await getSupabase()?.auth.signInWithPassword({ email, password })) ?? { error: true };
  if (e2) return false;
  rememberEmailLogin(email);
  return true;
}
