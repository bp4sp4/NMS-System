import { createClient } from "@supabase/supabase-js";

// Supabase 클라이언트 초기화 (클라이언트 측, RLS 적용)
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  {
    auth: {
      persistSession: true, // 세션을 자동으로 저장
      autoRefreshToken: true, // 토큰 자동 갱신 활성화
      detectSessionInUrl: true, // URL에서 세션 감지
    },
    db: {
      schema: "public",
    },
    global: {
      headers: {
        Accept: "application/json",
      },
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
  }
);

// 서버 전용 Supabase 클라이언트 (RLS 우회, 서버 측 작업용)
export const supabaseAdmin = (() => {
  // 클라이언트에서는 null 반환
  if (typeof window !== "undefined") {
    return null;
  }

  // 서버 측에서만 실행
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!serviceRoleKey) {
    console.error("⚠️ SUPABASE_SERVICE_ROLE_KEY가 설정되지 않았습니다!");
    console.error("서버 측 연차 차감 기능이 작동하지 않을 수 있습니다.");
    return null;
  }

  console.log("✅ SUPABASE_SERVICE_ROLE_KEY가 설정되었습니다.");
  console.log("키 길이:", serviceRoleKey.length);
  console.log("키 시작 부분:", serviceRoleKey.substring(0, 20) + "...");

  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    db: {
      schema: "public",
    },
  });
})();
