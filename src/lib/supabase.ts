import { createClient } from "@supabase/supabase-js";

// 환경 변수 확인
if (typeof window === "undefined") {
  // 서버 측에서만 환경 변수 확인
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    console.error("⚠️ NEXT_PUBLIC_SUPABASE_URL이 설정되지 않았습니다!");
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    console.error("⚠️ NEXT_PUBLIC_SUPABASE_ANON_KEY가 설정되지 않았습니다!");
  }
}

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

// 연결 상태 확인 헬퍼 함수
export async function checkSupabaseConnection(): Promise<{
  connected: boolean;
  error?: string;
  details?: string;
}> {
  try {
    const { data, error } = await supabase
      .from("users")
      .select("id")
      .limit(1);

    if (error) {
      // 에러 타입별 상세 메시지
      if (error.message?.includes("Internal server error")) {
        return {
          connected: false,
          error: "데이터베이스 서버 오류",
          details:
            "Supabase 프로젝트가 일시 중지되었거나 서비스 장애가 발생했을 수 있습니다. Supabase 대시보드에서 프로젝트 상태를 확인해주세요.",
        };
      }
      if (error.code === "PGRST301" || error.message?.includes("timeout")) {
        return {
          connected: false,
          error: "연결 타임아웃",
          details: "네트워크 연결 문제가 발생했습니다. 인터넷 연결을 확인해주세요.",
        };
      }
      return {
        connected: false,
        error: error.message || "알 수 없는 오류",
        details: error.hint || error.details || undefined,
      };
    }

    return { connected: true };
  } catch (err) {
    return {
      connected: false,
      error: err instanceof Error ? err.message : "알 수 없는 오류",
      details: "데이터베이스 연결을 확인할 수 없습니다.",
    };
  }
}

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
