import { supabase } from "./supabase";
import { logger } from "./logger";
import type { User } from "@/types/user";

// 사용자 프로필 조회 함수
export const getUserProfile = async (userId: string): Promise<User | null> => {
  try {
    const { data: userData, error } = await supabase
      .from("users")
      .select("*")
      .eq("id", userId)
      .single();

    if (error) {
      logger.error("Error fetching user profile:", error);
      return null;
    }

    if (!userData) {
      return null;
    }

    const user: User = {
      avatar: null,
      id: userData.id,
      email: userData.email,
      name: userData.name,
      branch: userData.branch,
      team: userData.team,
      hire_date: userData.hire_date,
      bank: userData.bank,
      bank_account: userData.bank_account,
      address: userData.address,
      detail_address: userData.detail_address,
      resident_number: userData.resident_number,
      emergency_contact: userData.emergency_contact,
      created_at: userData.created_at,
      updated_at: userData.updated_at,
    };

    return user;
  } catch (error) {
    logger.error("getUserProfile 오류:", error);
    return null;
  }
};

// 사용자 아바타 URL 조회 함수
export const getUserAvatar = async (userId: string): Promise<string | null> => {
  try {
    const { data, error } = await supabase
      .from("user_profiles")
      .select("avatar")
      .eq("user_id", userId)
      .single();

    if (error) {
      logger.error("Error fetching user avatar:", error);
      return null;
    }

    return data?.avatar || null;
  } catch (error) {
    logger.error("getUserAvatar 오류:", error);
    return null;
  }
};

// 기본 사용자 정보 조회
export const getUserBasicInfo = async (userId: string) => {
  try {
    // 1단계: 기본 사용자 정보 조회
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select(
        "id, email, name, branch, team, position_id, is_admin, is_super_admin, created_at, updated_at"
      )
      .eq("id", userId)
      .single();

    if (userError) {
      logger.error("사용자 정보 조회 오류:", userError);
      return null;
    }

    // 2단계: 직급 정보 조회 (사용자 테이블의 position_id 사용)
    let positionName = null;
    if (userData.position_id) {
      logger.log("조회할 position_id:", userData.position_id);
      const { data: positionData, error: positionError } = await supabase
        .from("positions")
        .select("name")
        .eq("id", userData.position_id)
        .single();

      logger.log("직급 조회 결과:", { positionData, positionError });

      if (positionError) {
        logger.error("직급 정보 조회 오류:", positionError);
      } else if (positionData) {
        positionName = positionData.name;
        logger.log("직급 정보:", positionName);
      }
    } else {
      logger.log("position_id가 없습니다:", userData);
    }

    // 3단계: 프로필 정보 조회 (아바타)
    let avatarUrl = null;
    const { data: profileData } = await supabase
      .from("user_profiles")
      .select("avatar")
      .eq("user_id", userId)
      .single();

    if (profileData?.avatar) {
      avatarUrl = profileData.avatar;
    }

    // 4단계: 데이터 합치기
    const result = {
      ...userData,
      position: positionName,
      avatar: avatarUrl,
    };

    logger.log("getUserBasicInfo 결과:", result);
    return result;
  } catch (error) {
    logger.error("사용자 정보 조회 중 오류:", error);
    return null;
  }
};

// 기본 사용자 정보 업데이트
export const updateUserBasicInfo = async (
  userId: string,
  data: {
    name: string;
    branch: string;
    team: string;
  }
) => {
  try {
    const { error } = await supabase
      .from("users")
      .update(data)
      .eq("id", userId);

    if (error) {
      throw error;
    }

    return { success: true };
  } catch (error) {
    logger.error("사용자 정보 업데이트 오류:", error);
    return { success: false, error };
  }
};

// 개인정보 업데이트
export const updateUserProfile = async (
  userId: string,
  data: {
    avatar?: string;
    hire_date?: string | null;
    bank?: string;
    bank_account?: string;
    address?: string;
    detail_address?: string;
    resident_number?: string;
    emergency_contact?: string;
  }
) => {
  try {
    const { error } = await supabase
      .from("user_profiles")
      .update(data)
      .eq("user_id", userId);

    if (error) {
      throw error;
    }

    return { success: true };
  } catch (error) {
    logger.error("개인정보 업데이트 오류:", error);
    return { success: false, error };
  }
};

// 전체 프로필 정보 조회 (기본 정보 + 개인정보)
export const getFullUserProfile = async (userId: string) => {
  try {
    // 기본 정보 조회
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("*")
      .eq("id", userId)
      .single();

    if (userError) {
      throw userError;
    }

    // 개인정보 조회
    const { data: profileData, error: profileError } = await supabase
      .from("user_profiles")
      .select("*")
      .eq("user_id", userId)
      .single();

    if (profileError) {
      throw profileError;
    }

    // 두 데이터 합치기
    return {
      ...userData,
      ...profileData,
    };
  } catch (error) {
    logger.error("전체 프로필 조회 오류:", error);
    return null;
  }
};
