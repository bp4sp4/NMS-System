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
  ) => Promise<{ success: boolean; user?: User; error?: string }>;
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
  deleteUserById: (id: string) => Promise<{ success: boolean; error?: string }>;
  removeUser: (id: string) => Promise<{ success: boolean; error?: string }>;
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
  const [user, setUser] = useState<User | null>(() => {
    // 초기 상태에서 로컬 스토리지에서 사용자 정보 즉시 확인
    if (typeof window !== "undefined") {
      try {
        const sessionData = localStorage.getItem("nms-user-session");
        if (sessionData) {
          const userSession = JSON.parse(sessionData);
          const sessionTime = new Date(userSession.loggedInAt || userSession.created_at);
          const currentTime = new Date();
          const diffHours = (currentTime.getTime() - sessionTime.getTime()) / (1000 * 60 * 60);
          
          if (diffHours <= 24) {
            return userSession as User;
          }
        }
      } catch (error) {
        console.error("초기 세션 복원 오류:", error);
      }
    }
    return null;
  });
  const [isLoading, setIsLoading] = useState(true);

  const setUserIdCookie = (userId: string | null) => {
    if (typeof document === "undefined") return;
    const maxAge = userId ? 60 * 60 * 24 : 0; // 24h, or delete immediately
    document.cookie = `userId=${userId ? encodeURIComponent(userId) : ""}; path=/; max-age=${maxAge}; sameSite=Lax`;
  };

  useEffect(() => {
    const initializeAuth = async () => {
      if (typeof window !== "undefined") {
        try {
          logger.log("AuthContext: 인증 초기화 시작");

          // 로컬 스토리지에서 세션 즉시 확인 (동기적으로 처리)
          const sessionData = localStorage.getItem("nms-user-session");
          
          if (sessionData) {
            try {
              const userSession = JSON.parse(sessionData);
              logger.log("AuthContext: 로컬 세션 발견, 사용자 복원");

              // 세션 만료 시간 확인 (24시간)
              const sessionTime = new Date(
                userSession.loggedInAt || userSession.created_at
              );
              const currentTime = new Date();
              const diffHours =
                (currentTime.getTime() - sessionTime.getTime()) /
                (1000 * 60 * 60);

              if (diffHours <= 24) {
                // 세션이 유효한 경우 - 데이터베이스에서 최신 사용자 정보 가져오기
                try {
                  const { getUserProfile } = await import('../lib/auth');
                  const latestUser = await getUserProfile(userSession.id);
                  if (latestUser) {
                    // 최신 사용자 정보로 업데이트
                    setUser(latestUser);
                    setUserIdCookie(latestUser.id);
                    // 로컬 스토리지도 업데이트
                    localStorage.setItem("nms-user-session", JSON.stringify({
                      ...userSession,
                      is_admin: latestUser.is_admin,
                      is_super_admin: latestUser.is_super_admin
                    }));
                  } else {
                    setUser(userSession as User);
                    setUserIdCookie(userSession.id);
                  }
                } catch (error) {
                  logger.error("AuthContext: 최신 사용자 정보 가져오기 실패:", error);
                  setUser(userSession as User);
                  setUserIdCookie(userSession.id);
                }
                setIsLoading(false); // 즉시 로딩 완료
                logger.log("AuthContext: 사용자 복원 완료");
                return; // 즉시 반환하여 빠른 복원
              } else {
                // 세션이 만료된 경우
                logger.log("AuthContext: 세션 만료됨");
                localStorage.removeItem("nms-user-session");
                setUser(null);
              }
            } catch (error) {
              logger.error("AuthContext: 세션 데이터 파싱 실패:", error);
              localStorage.removeItem("nms-user-session");
              setUser(null);
            }
          } else {
            logger.log("AuthContext: 로컬 세션 없음");
            setUser(null);
          }
        } catch (error) {
          logger.error("AuthContext: 인증 초기화 오류:", error);
          setUser(null);
        } finally {
          setIsLoading(false);
          logger.log("AuthContext: 인증 초기화 완료");
        }
      }
    };

    initializeAuth();

    // Supabase 세션 변경 리스너
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        logger.log("AuthContext: Supabase 세션 변경 감지:", event, session ? "세션 있음" : "세션 없음");
        
        if (event === 'SIGNED_OUT') {
          logger.log("AuthContext: 명시적 로그아웃 감지");
          setUser(null);
          localStorage.removeItem("nms-user-session");
        } else if (event === 'SIGNED_IN' && session) {
          logger.log("AuthContext: 새 세션 감지");
          // 세션이 갱신된 경우 사용자 정보 다시 로드
          const sessionData = localStorage.getItem("nms-user-session");
          if (sessionData) {
            const userSession = JSON.parse(sessionData);
            setUser(userSession);
          }
        } else if (event === 'INITIAL_SESSION') {
          logger.log("AuthContext: 초기 세션 확인 완료");
          // INITIAL_SESSION에서는 로컬 세션을 유지 (로그아웃 처리하지 않음)
        }
      }
    );

    return () => {
      subscription.unsubscribe();
    };
  }, []);

    const signIn = async (email: string, password: string) => {
    try {
      const result = await authSignIn(email, password);
      
      if (result && result.success && result.user) {
        // 로그인 시간 추가
        const userWithLoginTime = {
          ...result.user,
          loggedInAt: new Date().toISOString(),
        };
        
        setUser(userWithLoginTime);
        localStorage.setItem("nms-user-session", JSON.stringify(userWithLoginTime));
        setUserIdCookie(userWithLoginTime.id);
        logger.log("AuthContext: 로그인 성공, 세션 저장");
        return result;
      }
      
      return { success: false, error: "로그인에 실패했습니다." };
    } catch (error) {
      logger.error("AuthContext: 로그인 오류:", error);
      return { success: false, error: "로그인 중 오류가 발생했습니다." };
    }
  };

  const signOut = () => {
    try {
      authSignOut();
      setUser(null);
      localStorage.removeItem("nms-user-session");
      setUserIdCookie(null);
      logger.log("AuthContext: 로그아웃 완료");
    } catch (error) {
      logger.error("AuthContext: 로그아웃 오류:", error);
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
      return await createUserByAdmin(userData);
    } catch (error) {
      logger.error("AuthContext: 사용자 생성 오류:", error);
      return { success: false, error: "사용자 생성 중 오류가 발생했습니다." };
    }
  };

  const getUsers = async () => {
    try {
      return await getAllUsers();
    } catch (error) {
      logger.error("AuthContext: 사용자 목록 조회 오류:", error);
      return null;
    }
  };

  const deleteUserById = async (id: string) => {
    try {
      return await deleteUser(id);
    } catch (error) {
      logger.error("AuthContext: 사용자 삭제 오류:", error);
      return { success: false, error: "사용자 삭제 중 오류가 발생했습니다." };
    }
  };

  const removeUser = async (id: string) => {
    try {
      return await deleteUser(id);
    } catch (error) {
      logger.error("AuthContext: 사용자 삭제 오류:", error);
      return { success: false, error: "사용자 삭제 중 오류가 발생했습니다." };
    }
  };

  const updateUser = (userData: Partial<User>) => {
    if (user) {
      const updatedUser = { ...user, ...userData };
      setUser(updatedUser);
      localStorage.setItem("nms-user-session", JSON.stringify(updatedUser));
    }
  };

  const value: AuthContextType = {
    user,
    isLoading,
    signIn,
    signOut,
    createUser,
    getUsers,
    deleteUserById,
    removeUser,
    updateUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};