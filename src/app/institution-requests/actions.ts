"use server";

import { supabaseAdmin } from "@/lib/supabase";
import { logger } from "@/lib/logger";

export async function updateInstitutionRequest(
  requestId: string,
  updateData: {
    institution: string;
    student_name: string;
    student_id: string;
    contact: string;
    request_content: string | null;
  },
  userId: string
) {
  try {
    if (!supabaseAdmin) {
      return { success: false, error: "서버 설정 오류가 발생했습니다." };
    }

    // userId 검증
    if (!userId) {
      return { success: false, error: "인증이 필요합니다." };
    }

    // 서버 측에서 사용자 존재 여부 확인 (보안 강화)
    const { data: userCheck, error: userCheckError } = await supabaseAdmin
      .from("users")
      .select("id")
      .eq("id", userId)
      .single();

    if (userCheckError || !userCheck) {
      return { success: false, error: "인증된 사용자를 찾을 수 없습니다." };
    }

    // 서버 측에서 사용자 권한 확인
    const { data: request, error: fetchError } = await supabaseAdmin
      .from("institution_requests")
      .select("institution_manager_id")
      .eq("id", requestId)
      .single();

    if (fetchError || !request) {
      return { success: false, error: "요청을 찾을 수 없습니다." };
    }

    // 권한 확인: 요청 생성자 또는 관리자만 수정 가능
    if (request.institution_manager_id !== userId) {
      // 관리자인지 확인
      const { data: user } = await supabaseAdmin
        .from("users")
        .select("is_admin, is_super_admin")
        .eq("id", userId)
        .single();

      if (!user || (!user.is_admin && !user.is_super_admin)) {
        return { success: false, error: "수정 권한이 없습니다." };
      }
    }

    // UPDATE 실행
    const { error } = await supabaseAdmin
      .from("institution_requests")
      .update(updateData)
      .eq("id", requestId);

    if (error) {
      logger.error("요청 수정 오류:", error);
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (error) {
    logger.error("요청 수정 오류:", error);
    return { success: false, error: "요청 수정 중 오류가 발생했습니다." };
  }
}

export async function deleteInstitutionRequest(
  requestId: string,
  userId: string
) {
  try {
    if (!supabaseAdmin) {
      return { success: false, error: "서버 설정 오류가 발생했습니다." };
    }

    // userId 검증
    if (!userId) {
      return { success: false, error: "인증이 필요합니다." };
    }

    // 서버 측에서 사용자 존재 여부 확인 (보안 강화)
    const { data: userCheck, error: userCheckError } = await supabaseAdmin
      .from("users")
      .select("id")
      .eq("id", userId)
      .single();

    if (userCheckError || !userCheck) {
      return { success: false, error: "인증된 사용자를 찾을 수 없습니다." };
    }

    // 서버 측에서 사용자 권한 확인
    const { data: request, error: fetchError } = await supabaseAdmin
      .from("institution_requests")
      .select("institution_manager_id")
      .eq("id", requestId)
      .single();

    if (fetchError || !request) {
      return { success: false, error: "요청을 찾을 수 없습니다." };
    }

    // 권한 확인: 요청 생성자 또는 관리자만 삭제 가능
    if (request.institution_manager_id !== userId) {
      // 관리자인지 확인
      const { data: user } = await supabaseAdmin
        .from("users")
        .select("is_admin, is_super_admin")
        .eq("id", userId)
        .single();

      if (!user || (!user.is_admin && !user.is_super_admin)) {
        return { success: false, error: "삭제 권한이 없습니다." };
      }
    }

    // DELETE 실행
    const { error } = await supabaseAdmin
      .from("institution_requests")
      .delete()
      .eq("id", requestId);

    if (error) {
      logger.error("요청 삭제 오류:", error);
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (error) {
    logger.error("요청 삭제 오류:", error);
    return { success: false, error: "요청 삭제 중 오류가 발생했습니다." };
  }
}

export async function retryInstitutionRequest(
  requestId: string,
  userId: string
) {
  try {
    if (!supabaseAdmin) {
      return { success: false, error: "서버 설정 오류가 발생했습니다." };
    }

    // userId 검증
    if (!userId) {
      return { success: false, error: "인증이 필요합니다." };
    }

    // 서버 측에서 사용자 존재 여부 확인
    const { data: userCheck, error: userCheckError } = await supabaseAdmin
      .from("users")
      .select("id, is_admin, is_super_admin")
      .eq("id", userId)
      .single();

    if (userCheckError || !userCheck) {
      return { success: false, error: "인증된 사용자를 찾을 수 없습니다." };
    }

    // 기존 요청 정보 가져오기
    const { data: originalRequest, error: fetchError } = await supabaseAdmin
      .from("institution_requests")
      .select("*")
      .eq("id", requestId)
      .single();

    if (fetchError || !originalRequest) {
      return { success: false, error: "요청을 찾을 수 없습니다." };
    }

    // 권한 확인: 요청 생성자 또는 관리자만 재요청 가능
    const isInstitutionManager = originalRequest.institution_manager_id === userId;
    const isAdmin = userCheck.is_admin || userCheck.is_super_admin;

    if (!isInstitutionManager && !isAdmin) {
      return { success: false, error: "재요청 권한이 없습니다." };
    }

    // 기존 요청을 복사하여 새 요청 생성 (처리 상태는 초기화)
    const newRequestData = {
      institution: originalRequest.institution,
      student_name: originalRequest.student_name,
      student_id: originalRequest.student_id,
      contact: originalRequest.contact,
      request_content: originalRequest.request_content,
      institution_manager_id: userId, // 현재 사용자로 설정
      // 매칭 정보와 처리 상태는 초기화 (새 요청이므로)
      matched_customer_id: null,
      matched_manager: null,
      matched_team_leader: null,
      is_processed_by_manager: false,
      is_confirmed_by_team_leader: false,
      processed_at: null,
      confirmed_at: null,
      manager_note: null,
      team_leader_note: null,
    };

    const { data: newRequest, error: insertError } = await supabaseAdmin
      .from("institution_requests")
      .insert(newRequestData)
      .select()
      .single();

    if (insertError) {
      logger.error("재요청 생성 오류:", insertError);
      return { success: false, error: insertError.message };
    }

    logger.log("재요청 생성 성공:", {
      originalRequestId: requestId,
      newRequestId: newRequest.id,
      userId,
    });

    return { success: true, data: newRequest };
  } catch (error) {
    logger.error("재요청 생성 오류:", error);
    return { success: false, error: "재요청 생성 중 오류가 발생했습니다." };
  }
}

export async function updateRequestStatus(
  requestId: string,
  updateData: {
    is_processed_by_manager?: boolean;
    is_confirmed_by_team_leader?: boolean;
    manager_note?: string | null;
    team_leader_note?: string | null;
    processed_at?: string | null;
    confirmed_at?: string | null;
  },
  userId: string,
  userName: string
) {
  try {
    if (!supabaseAdmin) {
      return { success: false, error: "서버 설정 오류가 발생했습니다." };
    }

    // userId 검증
    if (!userId || !userName) {
      return { success: false, error: "인증이 필요합니다." };
    }

    // 서버 측에서 사용자 존재 여부 확인
    const { data: userCheck, error: userCheckError } = await supabaseAdmin
      .from("users")
      .select("id, name, is_admin, is_super_admin")
      .eq("id", userId)
      .single();

    if (userCheckError || !userCheck) {
      return { success: false, error: "인증된 사용자를 찾을 수 없습니다." };
    }

    // 요청 정보 가져오기
    const { data: request, error: fetchError } = await supabaseAdmin
      .from("institution_requests")
      .select("matched_manager, matched_team_leader, institution_manager_id, institution, student_name, student_id, contact, matched_customer_id")
      .eq("id", requestId)
      .single();

    if (fetchError || !request) {
      logger.error("요청 조회 오류:", fetchError);
      return { success: false, error: "요청을 찾을 수 없습니다." };
    }

    // 매칭이 안 된 경우 customers 데이터에서 자동 매칭 시도
    if (!request.matched_manager && !request.matched_team_leader && !request.matched_customer_id) {
      try {
        // 기관명과 이름으로 필터링 (학생ID는 선택적)
        const { data: customersList, error: customerError } = await supabaseAdmin
          .from("customers")
          .select("id, institution, customer_name, student_id, contact, manager, team")
          .eq("institution", request.institution)
          .eq("customer_name", request.student_name);

        if (!customerError && customersList && customersList.length > 0) {
          // 연락처 매칭 확인 (포맷팅 무시)
          const requestContact = (request.contact || "").replace(/\D/g, "");
          
          // 연락처가 일치하는 고객 찾기
          const customers = customersList.find((customer) => {
            const customerContact = (customer.contact || "").replace(/\D/g, "");
            return requestContact === customerContact;
          });
          
          if (customers) {
            // 팀장 매핑 (간단한 로직)
            const teamLeaderMap: Record<string, string> = {
              "장은혜": "장은혜",
              "서인식": "장은혜",
              "신푸른": "장은혜",
              "강도연": "장은혜",
              "강보람": "장은혜",
              "권성범": "장은혜",
              "김정원": "장은혜",
              "김하준": "장은혜",
              "오상훈": "장은혜",
              "윤수경": "장은혜",
              "이재준": "장은혜",
              "임주영": "장은혜",
              "조상현": "장은혜",
              "조성혁": "장은혜",
              "홍성찬": "장은혜",
              "이하은": "장은혜",
              "이영조": "이하은",
              "이준구": "이하은",
              "배상욱": "이하은",
              "박서연": "배상욱",
              "장윤희": "배상욱",
              "김채완": "장은혜",
              "조민서": "김채완",
              "김정현": "김채완",
            };
            
            const teamLeader = teamLeaderMap[customers.manager?.trim() || ""] || customers.manager || null;
            
            // 매칭 정보 업데이트
            await supabaseAdmin
              .from("institution_requests")
              .update({
                matched_customer_id: customers.id,
                matched_manager: customers.manager || null,
                matched_team_leader: teamLeader,
              })
              .eq("id", requestId);
            
            // 업데이트된 정보로 request 객체 갱신
            request.matched_customer_id = customers.id;
            request.matched_manager = customers.manager || null;
            request.matched_team_leader = teamLeader;
            
            logger.log("자동 매칭 성공:", {
              requestId,
              matchedManager: request.matched_manager,
              matchedTeamLeader: request.matched_team_leader
            });
          }
        }
      } catch (matchError) {
        logger.error("자동 매칭 오류:", matchError);
        // 매칭 실패해도 계속 진행
      }
    }

    // 권한 확인 (이름 비교 시 공백 제거 및 대소문자 무시)
    const normalizedManagerName = (request.matched_manager || "").trim();
    const normalizedTeamLeaderName = (request.matched_team_leader || "").trim();
    const normalizedUserName = (userCheck.name || "").trim();
    
    const isManager = normalizedManagerName === normalizedUserName;
    const isTeamLeader = normalizedTeamLeaderName === normalizedUserName;
    const isInstitutionManager = request.institution_manager_id === userId;
    const isAdmin = userCheck.is_admin || userCheck.is_super_admin;

    // 디버깅 로그
    logger.log("권한 확인:", {
      requestId,
      userId,
      userName: userCheck.name,
      matchedManager: request.matched_manager,
      matchedTeamLeader: request.matched_team_leader,
      isManager,
      isTeamLeader,
      isAdmin,
      updateData
    });

    // 메모만 업데이트하는 경우도 권한 확인
    const hasManagerNote = updateData.manager_note !== undefined;
    const hasTeamLeaderNote = updateData.team_leader_note !== undefined;
    const hasManagerStatus = updateData.is_processed_by_manager !== undefined;
    const hasTeamLeaderStatus = updateData.is_confirmed_by_team_leader !== undefined;

    // 담당자 관련 업데이트 권한 확인
    if ((hasManagerNote || hasManagerStatus) && !isManager && !isAdmin) {
      logger.error("담당자 권한 없음:", {
        hasManagerNote,
        hasManagerStatus,
        isManager,
        isAdmin,
        matchedManager: request.matched_manager,
        userName: userCheck.name
      });
      return { success: false, error: "담당자만 처리할 수 있습니다." };
    }

    // 소속팀장 관련 업데이트 권한 확인
    if ((hasTeamLeaderNote || hasTeamLeaderStatus) && !isTeamLeader && !isAdmin) {
      logger.error("소속팀장 권한 없음:", {
        hasTeamLeaderNote,
        hasTeamLeaderStatus,
        isTeamLeader,
        isAdmin,
        matchedTeamLeader: request.matched_team_leader,
        userName: userCheck.name
      });
      return { success: false, error: "소속팀장만 확인할 수 있습니다." };
    }

    // UPDATE 실행
    const { error } = await supabaseAdmin
      .from("institution_requests")
      .update(updateData)
      .eq("id", requestId);

    if (error) {
      logger.error("요청 상태 업데이트 오류:", error);
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (error) {
    logger.error("요청 상태 업데이트 오류:", error);
    return { success: false, error: "요청 상태 업데이트 중 오류가 발생했습니다." };
  }
}

