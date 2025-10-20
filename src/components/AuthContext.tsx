"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import {
  signIn as authSignIn,
  signOut as authSignOut,
  getUserProfile,
  createUserByAdmin,
  getAllUsers,
  deleteUser,
} from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import type { User } from "@/types/user";
import { logger } from "@/lib/logger";

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  signIn: (
    email: string,
    password: string
  ) => Promise<{ success: boolean; error?: string }>;
  signOut: () => void;
  createUser: (userData: {
    email: string;
    password: string;
    name: string;
    branch: string;
    team: string;
    position_id?: number;
  }) => Promise<{ success: boolean; error?: string }>;
  getUsers: () => Promise<User[] | null>;
  removeUser: (userId: string) => Promise<{ success: boolean; error?: string }>;
  updateUser: (userData: Partial<User>) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const initializeAuth = async () => {
      if (typeof window !== "undefined") {
        try {
          logger.log("AuthContext: 인증 초기화 시작");

          // Supabase 세션 상태 확인
          const { data: { session }, error } = await supabase.auth.getSession();
          if (error) {
            logger.error("AuthContext: Supabase 세션 확인 오류:", error);
          } else if (session) {
            logger.log("AuthContext: 유효한 Supabase 세션 발견");
          }

          // 로컬 스토리지에서 세션 확인
          const sessionData = localStorage.getItem("nms-user-session");
          logger.log(
            "AuthContext: 로컬 스토리지 세션 데이터:",
            sessionData ? "존재" : "없음"
          );

          if (sessionData) {
            try {
              const userSession = JSON.parse(sessionData);
              logger.log("AuthContext: 파싱된 사용자 세션:", userSession);

              // 세션 만료 시간 확인 (24시간)
              const sessionTime = new Date(
                userSession.loggedInAt || userSession.created_at
              );
              const currentTime = new Date();
              const diffHours =
                (currentTime.getTime() - sessionTime.getTime()) /
                (1000 * 60 * 60);

              logger.log("AuthContext: 세션 시간 차이:", diffHours, "시간");

              if (diffHours > 24) {
                // 세션이 만료된 경우
                logger.log("AuthContext: 세션 만료됨, 제거");
                localStorage.removeItem("nms-user-session");
                setUser(null);
              } else {
                // 세션이 유효한 경우 - 직급 정보 포함하여 조회
                logger.log("AuthContext: 세션 유효, 사용자 정보 조회 시작");
                try {
                  const { getUserBasicInfo } = await import("@/lib/profile");
                  const fullUserInfo = await getUserBasicInfo(userSession.id);
                  if (fullUserInfo) {
                    logger.log(
                      "AuthContext: 완전한 사용자 정보 조회 성공:",
                      fullUserInfo
                    );
                    // loggedInAt 시간 유지
                    const updatedUserInfo = {
                      ...fullUserInfo,
                      loggedInAt: userSession.loggedInAt,
                    };
                    setUser(updatedUserInfo);
                    // 로컬 스토리지도 업데이트
                    localStorage.setItem(
                      "nms-user-session",
                      JSON.stringify(updatedUserInfo)
                    );
                  } else {
                    logger.warn(
                      "AuthContext: 직급 정보 조회 실패, 기본 정보로 설정"
                    );
                    setUser(userSession as User);
                  }
                } catch (profileError) {
                  logger.error(
                    "AuthContext: 직급 정보 조회 실패, 기본 정보로 설정:",
                    profileError
                  );
                  setUser(userSession as User);
                }
              }
            } catch (error) {
              // 세션 데이터 파싱 실패 시 제거
              logger.error("AuthContext: 세션 데이터 파싱 실패:", error);
              localStorage.removeItem("nms-user-session");
              setUser(null);
            }
          } else {
            logger.log("AuthContext: 로컬 스토리지에 세션 없음");
            setUser(null);
          }
        } catch (error) {
          logger.error("AuthContext: 인증 초기화 오류:", error);
          setUser(null);
        }

        setIsLoading(false);
        logger.log("AuthContext: 인증 초기화 완료");
      }
    };

    initializeAuth();

    // Supabase 세션 변경 리스너
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        logger.log("AuthContext: Supabase 세션 변경 감지:", event, session ? "세션 있음" : "세션 없음");
        
        if (event === 'SIGNED_OUT' || !session) {
          logger.log("AuthContext: 세션 만료 또는 로그아웃 감지");
          setUser(null);
          localStorage.removeItem("nms-user-session");
        } else if (event === 'SIGNED_IN' && session) {
          logger.log("AuthContext: 새 세션 감지, 사용자 정보 업데이트");
          // 세션이 갱신된 경우 사용자 정보 다시 로드
          const sessionData = localStorage.getItem("nms-user-session");
          if (sessionData) {
            const userSession = JSON.parse(sessionData);
            setUser(userSession);
          }
        }
      }
    );

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    try {
      logger.log("AuthContext: 로그인 시작");
      await authSignIn(email, password);
      logger.log("AuthContext: authSignIn 성공");

      // 로그인 성공 후 세션 확인
      const sessionData = localStorage.getItem("nms-user-session");
      logger.log(
        "AuthContext: 로그인 후 세션 데이터:",
        sessionData ? "존재" : "없음"
      );

      if (sessionData) {
        const userSession = JSON.parse(sessionData);
        logger.log("AuthContext: 로그인 후 사용자 세션:", userSession);

        // 직급 정보를 포함한 완전한 사용자 정보 조회
        try {
          logger.log("AuthContext: 직급 정보 조회 시작");
          const { getUserBasicInfo } = await import("@/lib/profile");
          const fullUserInfo = await getUserBasicInfo(userSession.id);
          if (fullUserInfo) {
            logger.log(
              "AuthContext: 완전한 사용자 정보 조회 성공:",
              fullUserInfo
            );
            // loggedInAt 시간 유지
            const updatedUserInfo = {
              ...fullUserInfo,
              loggedInAt: userSession.loggedInAt,
            };
            setUser(updatedUserInfo);
            // 로컬 스토리지도 업데이트
            localStorage.setItem(
              "nms-user-session",
              JSON.stringify(updatedUserInfo)
            );
            logger.log("AuthContext: 사용자 정보 설정 완료");
          } else {
            logger.warn("AuthContext: 직급 정보 조회 실패, 기본 정보로 설정");
            setUser(userSession as User);
          }
        } catch (profileError) {
          logger.error(
            "AuthContext: 직급 정보 조회 실패, 기본 정보로 설정:",
            profileError
          );
          setUser(userSession as User);
        }
      } else {
        logger.error("AuthContext: 로그인 후 세션 데이터가 없음!");
      }

      return { success: true };
    } catch (error: unknown) {
      logger.error("AuthContext: 로그인 오류:", error);
      const errorMessage =
        error instanceof Error
          ? error.message
          : "로그인 중 오류가 발생했습니다.";
      return { success: false, error: errorMessage };
    }
  };

  const signOut = async () => {
    await authSignOut();
    setUser(null);

    // 로그아웃 후 로그인 페이지로 리다이렉트
    if (typeof window !== "undefined") {
      window.location.href = "/auth/login";
    }
  };

  const createUser = async (userData: {
    email: string;
    password: string;
    name: string;
    branch: string;
    team: string;
    position_id?: number;
  }) => {
    try {
      const result = await createUserByAdmin(userData);
      return result;
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : "사용자 생성 중 오류가 발생했습니다.";
      return { success: false, error: errorMessage };
    }
  };

  const getUsers = async () => {
    try {
      return await getAllUsers();
    } catch (error) {
      logger.error("사용자 목록 조회 오류:", error);
      return null;
    }
  };

  const removeUser = async (userId: string) => {
    try {
      return await deleteUser(userId);
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : "사용자 삭제 중 오류가 발생했습니다.";
      return { success: false, error: errorMessage };
    }
  };

  const updateUser = (userData: Partial<User>) => {
    if (user) {
      const updatedUser = { ...user, ...userData };
      setUser(updatedUser);

      // 로컬 스토리지도 업데이트
      const sessionData = localStorage.getItem("nms-user-session");
      if (sessionData) {
        const userSession = JSON.parse(sessionData);
        const updatedSession = { ...userSession, ...userData };
        localStorage.setItem(
          "nms-user-session",
          JSON.stringify(updatedSession)
        );
      }
    }
  };

  const value = {
    user,
    isLoading,
    signIn,
    signOut,
    createUser,
    getUsers,
    removeUser,
    updateUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
