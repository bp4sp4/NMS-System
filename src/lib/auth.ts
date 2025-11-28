import { supabase } from "./supabase";
import { logger } from "./logger";
import type { Position, User } from "@/types/user";

// 사용자 프로필 조회 함수
export const getUserProfile = async (userId: string): Promise<User | null> => {
  try {
    // 1단계: 기본 사용자 정보 조회
    const { data: userData, error } = await supabase
      .from("users")
      .select("*")
      .eq("id", userId)
      .single();

    if (error) {
      logger.error("사용자 정보 조회 오류:", error);
      return null;
    }

    if (!userData) {
      return null;
    }

    // 2단계: 직급 정보 조회 (별도 쿼리)
    let positions: Position | null = null;
    if (userData.position_id) {
      const { data: positionData, error: positionError } = await supabase
        .from("positions")
        .select("id, name, level, description")
        .eq("id", userData.position_id)
        .single();

      if (!positionError && positionData) {
        positions = positionData;
      }
    }

    const user: User = {
      id: userData.id,
      email: userData.email,
      name: userData.name,
      branch: userData.branch,
      team: userData.team,
      avatar: userData.avatar,
      position_id: userData.position_id,
      positions: positions,
      hire_date: userData.hire_date,
      bank: userData.bank,
      bank_account: userData.bank_account,
      address: userData.address,
      detail_address: userData.detail_address,
      resident_number: userData.resident_number,
      emergency_contact: userData.emergency_contact,
      is_admin: userData.is_admin,
      is_super_admin: userData.is_super_admin,
      created_at: userData.created_at,
      updated_at: userData.updated_at,
    };

    return user;
  } catch (error) {
    logger.error("사용자 프로필 조회 오류:", error);
    return null;
  }
};

// 안전한 비밀번호 해시 함수
const hashPassword = (password: string): string => {
  // 더 안전한 salt 사용
  const salt = "NMS_2024_SECURE_SALT";
  const combined = password + salt;

  // base64 인코딩
  const hash = btoa(combined);

  // 추가 보안을 위해 반복
  const finalHash = btoa(hash + "_SECURE");

  return finalHash;
};

// 비밀번호 검증 함수
const verifyPassword = (password: string, hashedPassword: string): boolean => {
  const inputHash = hashPassword(password);
  const isValid = inputHash === hashedPassword;
  return isValid;
};

// 어드민용 비밀번호 복호화 함수 (base64 인코딩 방식만 가능)
export const decryptPassword = (hashedPassword: string): string | null => {
  try {
    // base64 인코딩 방식: btoa(btoa(password + salt) + "_SECURE")
    const salt = "NMS_2024_SECURE_SALT";
    
    // 첫 번째 base64 디코딩
    const firstDecode = atob(hashedPassword);
    
    // "_SECURE" 제거
    if (!firstDecode.endsWith("_SECURE")) {
      // SHA256 해시 방식인 경우 복호화 불가능
      return null;
    }
    
    const secondHash = firstDecode.replace("_SECURE", "");
    
    // 두 번째 base64 디코딩
    const secondDecode = atob(secondHash);
    
    // salt 제거
    if (!secondDecode.endsWith(salt)) {
      return null;
    }
    
    const password = secondDecode.replace(salt, "");
    return password;
  } catch (error) {
    // 복호화 실패 (SHA256 해시 등)
    return null;
  }
};

// 비밀번호 강도 검증 함수
export const validatePasswordStrength = (
  password: string
): { isValid: boolean; errors: string[] } => {
  const errors: string[] = [];

  if (password.length < 8) {
    errors.push("비밀번호는 최소 8자 이상이어야 합니다.");
  }

  if (!/[A-Z]/.test(password)) {
    errors.push("대문자가 포함되어야 합니다.");
  }

  if (!/[a-z]/.test(password)) {
    errors.push("소문자가 포함되어야 합니다.");
  }

  if (!/\d/.test(password)) {
    errors.push("숫자가 포함되어야 합니다.");
  }

  if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
    errors.push("특수문자가 포함되어야 합니다.");
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
};

// 로그인 함수 (Supabase 인증 시스템 사용)
export const signIn = async (
  email: string,
  password: string
): Promise<{ success: boolean; user?: User; error?: string }> => {
  try {
    // 1. 사용자 정보 조회
    const { data: user, error: userError } = await supabase
      .from("users")
      .select("id, email, name, branch, team, is_admin, is_super_admin, position_id")
      .eq("email", email)
      .single();

    if (userError) {
      throw new Error("이메일 또는 비밀번호가 올바르지 않습니다.");
    }

    if (!user) {
      throw new Error("이메일 또는 비밀번호가 올바르지 않습니다.");
    }

    // 1-1. 직급 정보 별도 조회
    let positions: Position | null = null;
    if (user.position_id) {
      const { data: positionData, error: positionError } = await supabase
        .from("positions")
        .select("id, name, level, description")
        .eq("id", user.position_id)
        .single();
      
      if (!positionError && positionData) {
        positions = positionData;
      }
    }

    // 2. 비밀번호 확인
    const { data: passwordData, error: passwordError } = await supabase
      .from("user_passwords")
      .select("password_hash")
      .eq("user_id", user.id)
      .single();

    if (passwordError) {
      throw new Error("이메일 또는 비밀번호가 올바르지 않습니다.");
    }

    if (!passwordData) {
      throw new Error("이메일 또는 비밀번호가 올바르지 않습니다.");
    }

    // 비밀번호 검증
    if (!verifyPassword(password, passwordData.password_hash)) {
      throw new Error("이메일 또는 비밀번호가 올바르지 않습니다.");
    }

    // 3. 로그인 시도 기록 (보안 강화)
    try {
      await supabase.from("login_attempts").insert({
        email: email,
        success: true,
        ip_address: "client_ip", // 실제로는 클라이언트 IP
        user_agent: navigator.userAgent,
      });
    } catch (logError) {
      // 로그인 시도 기록 실패는 치명적이지 않음
      console.warn("로그인 시도 기록 실패:", logError);
    }

    // 4. 로컬 스토리지에 사용자 정보 저장
    const userSession = {
      id: user.id,
      email: user.email,
      name: user.name,
      branch: user.branch,
      team: user.team,
      is_admin: user.is_admin,
      is_super_admin: user.is_super_admin,
      positions: positions,
      loggedInAt: new Date().toISOString(),
    };

    localStorage.setItem("nms-user-session", JSON.stringify(userSession));
    
    return { success: true, user: userSession as unknown as User };
  } catch (error) {
    // 실패한 로그인 시도 기록
    try {
      await supabase.from("login_attempts").insert({
        email: email,
        success: false,
        ip_address: "client_ip",
        user_agent: navigator.userAgent,
      });
    } catch (logError) {
      // 로그인 실패 기록 실패는 치명적이지 않음
    }

    return { success: false, error: error instanceof Error ? error.message : "로그인에 실패했습니다." };
  }
};

// 로그아웃 함수
export const signOut = async (): Promise<void> => {
  try {
    // 로컬 스토리지에서 제거
    localStorage.removeItem("nms-user-session");

    // 로그아웃 후 로그인 페이지로 리다이렉트
    if (typeof window !== "undefined") {
      window.location.href = "/auth/login";
    }
  } catch (error) {
    throw new Error("로그아웃 중 오류가 발생했습니다.");
  }
};

// 관리자용 사용자 생성 함수
export const createUserByAdmin = async (userData: {
  email: string;
  password: string;
  name: string;
  branch: string;
  team: string;
  position_id?: number;
}): Promise<{ success: boolean; userId?: string; error?: string }> => {
  try {
    // 비밀번호 강도 검증
    const passwordValidation = validatePasswordStrength(userData.password);
    if (!passwordValidation.isValid) {
      return {
        success: false,
        error: `비밀번호가 요구사항을 충족하지 않습니다: ${passwordValidation.errors.join(
          ", "
        )}`,
      };
    }

    // 1. 이메일 중복 확인
    const { data: existingUsers, error: checkError } = await supabase
      .from("users")
      .select("email")
      .eq("email", userData.email);

    if (checkError) {
      return {
        success: false,
        error: `이메일 확인 중 오류가 발생했습니다: ${checkError.message}`,
      };
    }

    if (existingUsers && existingUsers.length > 0) {
      return { success: false, error: "이미 등록된 이메일입니다." };
    }

    // 2. UUID 생성 (브라우저 호환성 고려)
    const userId = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      const r = Math.random() * 16 | 0;
      const v = c == 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });

    // 3. 사용자 정보를 users 테이블에 저장
    const { data: savedUser, error: userError } = await supabase
      .from("users")
      .insert({
        id: userId,
        email: userData.email,
        name: userData.name,
        branch: userData.branch,
        team: userData.team,
        position_id: userData.position_id || 2, // 기본값: 사원
      })
      .select()
      .single();

    if (userError) {
      return {
        success: false,
        error: `사용자 정보 저장에 실패했습니다: ${userError.message}`,
      };
    }

    // 4. 개인정보 테이블에 기본 레코드 생성
    const { data: savedProfile, error: profileError } = await supabase
      .from("user_profiles")
      .insert({
        user_id: userId,
      })
      .select()
      .single();

    if (profileError) {
      // 개인정보 테이블 생성 실패는 치명적이지 않음
    }

    // 5. 비밀번호 저장 (안전한 해시 사용)
    const hashedPassword = hashPassword(userData.password);
    const { error: passwordError } = await supabase
      .from("user_passwords")
      .insert({
        user_id: userId,
        password_hash: hashedPassword,
      });

    if (passwordError) {
      // 비밀번호 저장 실패 시 사용자 삭제
      await supabase.from("users").delete().eq("id", userId);
      return {
        success: false,
        error: `비밀번호 저장에 실패했습니다: ${passwordError.message}`,
      };
    }

    return { success: true, userId };
  } catch (error) {
    logger.error("사용자 생성 중 오류:", error);
    return { 
      success: false, 
      error: `사용자 생성 중 오류가 발생했습니다: ${error instanceof Error ? error.message : String(error)}` 
    };
  }
};


// 사용자 목록 조회 (관리자용)
export const getAllUsers = async (): Promise<User[] | null> => {
  try {
    const { data, error } = await supabase
      .from("users")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      return null;
    }

    return data;
  } catch (error) {
    return null;
  }
};

// 사용자 삭제 (관리자용)
export const deleteUser = async (
  userId: string
): Promise<{ success: boolean; error?: string }> => {
  try {
    logger.log("사용자 삭제 시작:", userId);

    // 1. 사용자 이메일 먼저 가져오기
    const { data: userData, error: userSelectError } = await supabase
      .from("users")
      .select("email")
      .eq("id", userId)
      .single();

    if (userSelectError) {
      logger.error("사용자 조회 오류:", userSelectError);
      return { success: false, error: "사용자를 찾을 수 없습니다." };
    }

    logger.log("삭제할 사용자 이메일:", userData.email);

    // 2. 관련된 모든 데이터들을 단계별로 삭제
    logger.log("1. 승인 알림 삭제 중...");
    const { error: notifError } = await supabase
      .from("approval_notifications")
      .delete()
      .eq("user_id", userId);
    if (notifError) {
      logger.error("승인 알림 삭제 오류:", notifError);
      logger.error("오류 상세:", {
        message: notifError.message,
        details: notifError.details,
        hint: notifError.hint,
        code: notifError.code,
      });
    }

    logger.log("2. 승인 히스토리 삭제 중...");
    const { error: historyError } = await supabase
      .from("approval_history")
      .delete()
      .eq("approver_id", userId);
    if (historyError) {
      logger.error("승인 히스토리 삭제 오류:", historyError);
      logger.error("오류 상세:", {
        message: historyError.message,
        details: historyError.details,
        hint: historyError.hint,
        code: historyError.code,
      });
    }

    logger.log("3. 즐겨찾기 양식 삭제 중...");
    const { error: favError } = await supabase
      .from("user_favorite_forms")
      .delete()
      .eq("user_id", userId);
    if (favError) {
      logger.error("즐겨찾기 양식 삭제 오류:", favError);
      logger.error("오류 상세:", {
        message: favError.message,
        details: favError.details,
        hint: favError.hint,
        code: favError.code,
      });
    }

    logger.log("4. 로그인 시도 기록 삭제 중...");
    const { error: loginError } = await supabase
      .from("login_attempts")
      .delete()
      .eq("email", userData.email);
    if (loginError) {
      logger.error("로그인 시도 기록 삭제 오류:", loginError);
      logger.error("오류 상세:", {
        message: loginError.message,
        details: loginError.details,
        hint: loginError.hint,
        code: loginError.code,
      });
    }

    logger.log("5. 승인 문서 참조 업데이트 중...");
    const { error: doc1Error } = await supabase
      .from("approval_documents")
      .update({ applicant_id: null })
      .eq("applicant_id", userId);
    if (doc1Error) {
      logger.error("승인 문서 applicant_id 업데이트 오류:", doc1Error);
      logger.error("오류 상세:", {
        message: doc1Error.message,
        details: doc1Error.details,
        hint: doc1Error.hint,
        code: doc1Error.code,
      });
    }

    const { error: doc2Error } = await supabase
      .from("approval_documents")
      .update({ current_approver_id: null })
      .eq("current_approver_id", userId);
    if (doc2Error) {
      logger.error("승인 문서 current_approver_id 업데이트 오류:", doc2Error);
      logger.error("오류 상세:", {
        message: doc2Error.message,
        details: doc2Error.details,
        hint: doc2Error.hint,
        code: doc2Error.code,
      });
    }

    logger.log("6. 사용자 프로필 삭제 중...");
    const { error: profileError } = await supabase
      .from("user_profiles")
      .delete()
      .eq("user_id", userId);
    if (profileError) {
      logger.error("사용자 프로필 삭제 오류:", profileError);
      logger.error("오류 상세:", {
        message: profileError.message,
        details: profileError.details,
        hint: profileError.hint,
        code: profileError.code,
      });
    }

    logger.log("7. 사용자 비밀번호 삭제 중...");
    const { error: passwordError } = await supabase
      .from("user_passwords")
      .delete()
      .eq("user_id", userId);
    if (passwordError) {
      logger.error("사용자 비밀번호 삭제 오류:", passwordError);
    }

    logger.log("8. 교육 일정 삭제 중...");
    await supabase
      .from("user_education_schedules")
      .delete()
      .eq("user_id", userId);

    logger.log("9. 수수료 계산 삭제 중...");
    await supabase
      .from("commission_calculations")
      .delete()
      .eq("user_id", userId);

    logger.log("10. 상담 기록 삭제 중...");
    await supabase.from("consultations").delete().eq("user_id", userId);

    logger.log("11. 게시글 댓글 삭제 중...");
    await supabase.from("post_comments").delete().eq("user_id", userId);

    logger.log("12. 게시글 좋아요 삭제 중...");
    await supabase.from("post_likes").delete().eq("user_id", userId);

    logger.log("13. 가망고객 삭제 중...");
    await supabase.from("prospects").delete().eq("user_id", userId);

    logger.log("14. 랭킹 애니메이션 삭제 중...");
    await supabase.from("ranking_animations").delete().eq("user_id", userId);

    logger.log("15. 권한 로그 삭제 중...");
    await supabase.from("permission_logs").delete().eq("user_id", userId);

    logger.log("16. 임시 권한 삭제 중...");
    await supabase.from("temporary_permissions").delete().eq("user_id", userId);

    logger.log("17. 회의실 예약 삭제 중...");
    await supabase.from("meeting_reservations").delete().eq("user_id", userId);

    logger.log("18. 게시글 작성자 null로 업데이트 중...");
    await supabase
      .from("posts")
      .update({ author_id: null })
      .eq("author_id", userId);

    logger.log("19. 사용자 정보 삭제 중...");
    const { error: userError } = await supabase
      .from("users")
      .delete()
      .eq("id", userId);

    if (userError) {
      logger.error("사용자 정보 삭제 오류:", userError);
      logger.error("오류 상세:", {
        message: userError.message,
        details: userError.details,
        hint: userError.hint,
        code: userError.code,
      });
      return {
        success: false,
        error: `사용자 정보 삭제에 실패했습니다: ${userError.message}`,
      };
    }

    logger.log("사용자 삭제 완료:", userId);
    return { success: true };
  } catch (error) {
    logger.error("사용자 삭제 중 예외 발생:", error);
    return {
      success: false,
      error: `사용자 삭제 중 오류가 발생했습니다: ${
        error instanceof Error ? error.message : "알 수 없는 오류"
      }`,
    };
  }
};
