import { supabase } from "./supabase";
import { logger } from "./logger";
import type { User } from "@/types/user";

export interface OnboardingStatus {
  basic_info: boolean;
  password_changed: boolean;
  avatar_set: boolean;
  program_downloaded: boolean;
  notification_received: boolean;
  completed: boolean;
}

/**
 * 사용자의 온보딩 완료 여부 확인
 */
export const checkOnboardingStatus = async (userId: string): Promise<OnboardingStatus | null> => {
  try {
    // 먼저 모든 컬럼을 포함하여 조회 시도
    const { data, error } = await supabase
      .from("users")
      .select("onboarding_basic_info, onboarding_password_changed, onboarding_avatar_set, onboarding_program_downloaded, onboarding_notification_received, onboarding_completed")
      .eq("id", userId)
      .single();

    if (error) {
      // 컬럼이 없는 경우를 대비해 개별 컬럼으로 조회 시도
      if (error.code === "42703" || error.message?.includes("column") || error.message?.includes("does not exist")) {
        logger.log("onboarding_avatar_set 컬럼이 없어 기본 컬럼만 조회합니다.");
        const { data: fallbackData, error: fallbackError } = await supabase
          .from("users")
          .select("onboarding_basic_info, onboarding_password_changed, onboarding_program_downloaded, onboarding_notification_received, onboarding_completed")
          .eq("id", userId)
          .single();

        if (fallbackError) {
          logger.error("온보딩 상태 조회 오류:", fallbackError);
          return null;
        }

        if (!fallbackData) {
          return null;
        }

        return {
          basic_info: fallbackData.onboarding_basic_info || false,
          password_changed: fallbackData.onboarding_password_changed || false,
          avatar_set: false, // 컬럼이 없으면 false로 처리
          program_downloaded: fallbackData.onboarding_program_downloaded || false,
          notification_received: fallbackData.onboarding_notification_received || false,
          completed: fallbackData.onboarding_completed || false,
        };
      }
      
      logger.error("온보딩 상태 조회 오류:", error);
      return null;
    }

    if (!data) {
      return null;
    }

    return {
      basic_info: data.onboarding_basic_info || false,
      password_changed: data.onboarding_password_changed || false,
      avatar_set: data.onboarding_avatar_set || false,
      program_downloaded: data.onboarding_program_downloaded || false,
      notification_received: data.onboarding_notification_received || false,
      completed: data.onboarding_completed || false,
    };
  } catch (error) {
    logger.error("온보딩 상태 조회 중 예외 발생:", error);
    return null;
  }
};

/**
 * 사용자의 프로필 정보가 완전한지 확인
 */
export const checkProfileComplete = async (userId: string): Promise<boolean> => {
  try {
    // users 테이블의 기본 정보 확인
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("name, email, branch, team")
      .eq("id", userId)
      .single();

    if (userError || !userData) {
      return false;
    }

    // 필수 필드 확인
    if (!userData.name || !userData.email || !userData.branch || !userData.team) {
      return false;
    }

    // user_profiles 테이블의 개인정보 확인
    const { data: profileData, error: profileError } = await supabase
      .from("user_profiles")
      .select("hire_date, bank, bank_account, address, detail_address, resident_number, emergency_contact, contact")
      .eq("user_id", userId)
      .single();

    if (profileError) {
      // 프로필이 없으면 미완료
      return false;
    }

    // 필수 개인정보 필드 확인 (공백 제거 후 체크)
    const requiredFields = [
      { value: profileData.hire_date, name: "hire_date" },
      { value: profileData.bank, name: "bank" },
      { value: profileData.bank_account, name: "bank_account" },
      { value: profileData.address, name: "address" },
      { value: profileData.detail_address, name: "detail_address" },
      { value: profileData.resident_number, name: "resident_number" },
      { value: profileData.emergency_contact, name: "emergency_contact" },
      { value: profileData.contact, name: "contact" },
    ];

    // 모든 필수 필드가 채워져 있는지 확인
    const allFieldsFilled = requiredFields.every(field => {
      if (!field.value) return false;
      const trimmed = typeof field.value === 'string' ? field.value.trim() : String(field.value).trim();
      return trimmed !== "";
    });

    return allFieldsFilled;
  } catch (error) {
    logger.error("프로필 완성도 확인 중 예외 발생:", error);
    return false;
  }
};

/**
 * 온보딩 단계 완료 처리
 */
export const completeOnboardingStep = async (
  userId: string,
  step: "basic_info" | "password_changed" | "avatar_set" | "program_downloaded" | "notification_received"
): Promise<{ success: boolean; error?: string }> => {
  try {
    const fieldMap = {
      basic_info: "onboarding_basic_info",
      password_changed: "onboarding_password_changed",
      avatar_set: "onboarding_avatar_set",
      program_downloaded: "onboarding_program_downloaded",
      notification_received: "onboarding_notification_received",
    };

    const fieldName = fieldMap[step];

    const { error } = await supabase
      .from("users")
      .update({ [fieldName]: true })
      .eq("id", userId);

    if (error) {
      // avatar_set 컬럼이 없는 경우 무시하고 성공으로 처리
      if (step === "avatar_set" && (error.code === "42703" || error.message?.includes("column") || error.message?.includes("does not exist"))) {
        logger.log("onboarding_avatar_set 컬럼이 없어 아바타 설정 단계를 건너뜁니다.");
        // 아바타 설정은 선택사항으로 처리하고 다음 단계로 진행
        await checkAndUpdateOnboardingCompleted(userId);
        return { success: true };
      }
      
      logger.error("온보딩 단계 완료 처리 오류:", error);
      return { success: false, error: error.message };
    }

    // 모든 단계가 완료되었는지 확인하고 onboarding_completed 업데이트
    await checkAndUpdateOnboardingCompleted(userId);

    return { success: true };
  } catch (error: any) {
    logger.error("온보딩 단계 완료 처리 중 예외 발생:", error);
    return { success: false, error: error.message };
  }
};

/**
 * 모든 온보딩 단계가 완료되었는지 확인하고 onboarding_completed 업데이트
 */
export const checkAndUpdateOnboardingCompleted = async (userId: string): Promise<void> => {
  try {
    const status = await checkOnboardingStatus(userId);
    if (!status) {
      return;
    }

    // avatar_set는 선택사항으로 처리 (컬럼이 없을 수 있음)
    const allStepsCompleted =
      status.basic_info &&
      status.password_changed &&
      (status.avatar_set !== undefined ? status.avatar_set : true) && // 컬럼이 없으면 true로 처리
      status.program_downloaded &&
      status.notification_received;

    if (allStepsCompleted && !status.completed) {
      const { error } = await supabase
        .from("users")
        .update({ onboarding_completed: true })
        .eq("id", userId);

      if (error) {
        logger.error("온보딩 완료 처리 오류:", error);
      } else {
        logger.log("온보딩 완료 처리 성공:", userId);
      }
    }
  } catch (error) {
    logger.error("온보딩 완료 확인 중 예외 발생:", error);
  }
};

