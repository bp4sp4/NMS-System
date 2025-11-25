import { supabase } from "./supabase";
import { logger } from "./logger";

export interface WorkCooperationRequest {
  id: string;
  requester_id: string;
  recipient_id: string;
  title: string;
  description: string;
  deadline_start: string | null;
  deadline_end: string | null;
  deadline: string | null;
  status:
    | "pending"
    | "approved"
    | "rejected"
    | "on_hold"
    | "completed"
    | "extended";
  response_status: "completed" | "on_hold" | "extended" | null;
  response_message: string | null;
  created_at: string;
  updated_at: string;
  responded_at: string | null;
  completed_at: string | null;
  requester_name?: string;
  recipient_name?: string;
  department?: string;
}

export interface CreateWorkCooperationRequest {
  requester_id: string;
  recipient_id: string;
  title: string;
  description: string;
  deadline: string;
  status: "pending";
  department?: string;
}

export interface UpdateWorkCooperationRequest {
  status?:
    | "pending"
    | "approved"
    | "rejected"
    | "on_hold"
    | "completed"
    | "extended";
  response_status?: "completed" | "on_hold" | "extended";
  response_message?: string;
}

export interface EditWorkCooperationRequest {
  title?: string;
  description?: string;
  deadline?: string;
  department?: string;
  recipient_id?: string;
}

// 업무협조요청 생성
export async function createWorkCooperationRequest(
  request: CreateWorkCooperationRequest
): Promise<{
  success: boolean;
  error?: string;
  data?: WorkCooperationRequest;
}> {
  try {
    const { data, error } = await supabase
      .from("work_cooperation_requests")
      .insert(request)
      .select("*")
      .single();

    if (error) {
      logger.error("업무협조요청 생성 오류:", error);
      return {
        success: false,
        error: `업무협조요청 생성 중 오류가 발생했습니다: ${error.message}`,
      };
    }

    // 사용자 정보를 별도로 조회
    const { data: users, error: usersError } = await supabase
      .from("users")
      .select("id, name")
      .in("id", [data.requester_id, data.recipient_id]);

    if (usersError) {
      logger.error("사용자 정보 조회 오류:", usersError);
    }

    const userMap = new Map(users?.map((user) => [user.id, user.name]) || []);

    const requesterName = userMap.get(data.requester_id) || "알 수 없음";
    const recipientName = userMap.get(data.recipient_id) || "알 수 없음";

    // 주의: Electron 앱은 주기적으로 /api/notifications를 폴링하여 알림을 받습니다
    // 웹에서 직접 Electron 앱으로 보내는 것이 아니라, Electron 앱이 새 요청을 감지합니다

    return {
      success: true,
      data: {
        ...data,
        requester_name: requesterName,
        recipient_name: recipientName,
      },
    };
  } catch (error) {
    logger.error("업무협조요청 생성 오류:", error);
    return {
      success: false,
      error: "업무협조요청 생성 중 오류가 발생했습니다.",
    };
  }
}

// 사용자의 업무협조요청 목록 조회 (보낸 요청 + 받은 요청)
export async function getWorkCooperationRequests(userId: string): Promise<{
  success: boolean;
  error?: string;
  data?: WorkCooperationRequest[];
}> {
  try {
    // 슈퍼 관리자 확인
    const { data: userData } = await supabase
      .from("users")
      .select("is_super_admin")
      .eq("id", userId)
      .single();
    
    const isSuperAdmin = userData?.is_super_admin === true;
    
    let query = supabase
      .from("work_cooperation_requests")
      .select("*")
      .order("created_at", { ascending: false });
    
    // 슈퍼 관리자가 아니면 자신 관련 데이터만 조회
    if (!isSuperAdmin) {
      query = query.or(`requester_id.eq.${userId},recipient_id.eq.${userId}`);
    }
    
    const { data, error } = await query;

    if (error) {
      logger.error("업무협조요청 조회 오류:", error);
      return {
        success: false,
        error: `업무협조요청 조회 중 오류가 발생했습니다: ${error.message}`,
      };
    }

    // 사용자 정보를 별도로 조회
    const userIds = [
      ...new Set(
        data.map((item) => [item.requester_id, item.recipient_id]).flat()
      ),
    ];
    const { data: users, error: usersError } = await supabase
      .from("users")
      .select("id, name")
      .in("id", userIds);

    if (usersError) {
      logger.error("사용자 정보 조회 오류:", usersError);
    }

    const userMap = new Map(users?.map((user) => [user.id, user.name]) || []);

    const requests = data.map((item) => ({
      ...item,
      requester_name: userMap.get(item.requester_id) || "알 수 없음",
      recipient_name: userMap.get(item.recipient_id) || "알 수 없음",
    }));

    return {
      success: true,
      data: requests,
    };
  } catch (error) {
    logger.error("업무협조요청 조회 오류:", error);
    return {
      success: false,
      error: "업무협조요청 조회 중 오류가 발생했습니다.",
    };
  }
}

// 특정 업무협조요청 조회
export async function getWorkCooperationRequest(requestId: string): Promise<{
  success: boolean;
  error?: string;
  data?: WorkCooperationRequest;
}> {
  try {
    const { data, error } = await supabase
      .from("work_cooperation_requests")
      .select("*")
      .eq("id", requestId)
      .single();

    if (error) {
      logger.error("업무협조요청 조회 오류:", error);
      return {
        success: false,
        error: `업무협조요청 조회 중 오류가 발생했습니다: ${error.message}`,
      };
    }

    // 사용자 정보를 별도로 조회
    const { data: users, error: usersError } = await supabase
      .from("users")
      .select("id, name")
      .in("id", [data.requester_id, data.recipient_id]);

    if (usersError) {
      logger.error("사용자 정보 조회 오류:", usersError);
    }

    const userMap = new Map(users?.map((user) => [user.id, user.name]) || []);

    return {
      success: true,
      data: {
        ...data,
        requester_name: userMap.get(data.requester_id) || "알 수 없음",
        recipient_name: userMap.get(data.recipient_id) || "알 수 없음",
      },
    };
  } catch (error) {
    logger.error("업무협조요청 조회 오류:", error);
    return {
      success: false,
      error: "업무협조요청 조회 중 오류가 발생했습니다.",
    };
  }
}

// 업무협조요청 응답 (승인/거절/보류)
export async function respondToWorkCooperationRequest(
  requestId: string,
  response: UpdateWorkCooperationRequest
): Promise<{
  success: boolean;
  error?: string;
  data?: WorkCooperationRequest;
}> {
  try {
    const updateData: any = {
      ...response,
      responded_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from("work_cooperation_requests")
      .update(updateData)
      .eq("id", requestId)
      .select("*")
      .single();

    if (error) {
      logger.error("업무협조요청 응답 오류:", error);
      return {
        success: false,
        error: `업무협조요청 응답 중 오류가 발생했습니다: ${error.message}`,
      };
    }

    return {
      success: true,
      data: {
        ...data,
        requester_name: data.requester?.name,
        recipient_name: data.recipient?.name,
      },
    };
  } catch (error) {
    logger.error("업무협조요청 응답 오류:", error);
    return {
      success: false,
      error: "업무협조요청 응답 중 오류가 발생했습니다.",
    };
  }
}

// 업무협조요청 상태 업데이트 (완료/보류/연장)
export async function updateWorkCooperationRequestStatus(
  requestId: string,
  statusUpdate: UpdateWorkCooperationRequest
): Promise<{
  success: boolean;
  error?: string;
  data?: WorkCooperationRequest;
}> {
  try {
    logger.log("updateWorkCooperationRequestStatus 호출됨:", {
      requestId,
      statusUpdate,
    });

    const updateData: any = {
      status: statusUpdate.status,
    };

    // 완료 상태일 때 완료 시간 추가
    if (statusUpdate.status === "completed") {
      updateData.completed_at = new Date().toISOString();
    }

    logger.log("업데이트할 데이터:", updateData);

    const { data, error } = await supabase
      .from("work_cooperation_requests")
      .update(updateData)
      .eq("id", requestId)
      .select("*")
      .single();

    if (error) {
      logger.error("업무협조요청 상태 업데이트 오류:", error);
      return {
        success: false,
        error: `업무협조요청 상태 업데이트 중 오류가 발생했습니다: ${error.message}`,
      };
    }

    logger.log("상태 업데이트 성공:", data);

    return {
      success: true,
      data: {
        ...data,
        requester_name: data.requester?.name,
        recipient_name: data.recipient?.name,
      },
    };
  } catch (error) {
    logger.error("업무협조요청 상태 업데이트 오류:", error);
    return {
      success: false,
      error: "업무협조요청 상태 업데이트 중 오류가 발생했습니다.",
    };
  }
}

// 사용자 목록 조회 (요청 수신자 선택용)
export async function getUsers(): Promise<{
  success: boolean;
  error?: string;
  data?: Array<{ id: string; name: string; email: string; branch: string; is_admin?: boolean; is_super_admin?: boolean }>;
}> {
  try {
    const { data, error } = await supabase
      .from("users")
      .select("id, name, email, branch, is_admin, is_super_admin")
      .order("name");

    if (error) {
      logger.error("사용자 목록 조회 오류:", error);
      return {
        success: false,
        error: `사용자 목록 조회 중 오류가 발생했습니다: ${error.message}`,
      };
    }

    return {
      success: true,
      data: data || [],
    };
  } catch (error) {
    logger.error("사용자 목록 조회 오류:", error);
    return {
      success: false,
      error: "사용자 목록 조회 중 오류가 발생했습니다.",
    };
  }
}

// 데드라인 임박 알림 조회
export async function getDeadlineAlerts(
  userId: string,
  days: number = 3
): Promise<{
  success: boolean;
  error?: string;
  data?: WorkCooperationRequest[];
}> {
  try {
    logger.log("getDeadlineAlerts 호출됨 - userId:", userId, "days:", days);
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + days);
    logger.log("조회 기간:", futureDate.toISOString());

    const now = new Date();
    const { data, error } = await supabase
      .from("work_cooperation_requests")
      .select("*")
      .or(`requester_id.eq.${userId},recipient_id.eq.${userId}`)
      .in("status", ["pending", "approved"]) // pending과 approved 상태 모두 포함
      .gte("deadline_end", now.toISOString()) // 현재 시간 이후인 항목만 (지나간 항목 제외)
      .lte("deadline_end", futureDate.toISOString()) // 3일 이내인 항목만
      .order("deadline_end", { ascending: true });

    if (error) {
      logger.error("데드라인 알림 조회 오류:", error);
      return {
        success: false,
        error: `데드라인 알림 조회 중 오류가 발생했습니다: ${error.message}`,
      };
    }

    logger.log("조회된 요청 수:", data?.length || 0);
    logger.log("조회된 요청들:", data);

    // 사용자 이름을 별도로 조회
    const requests = await Promise.all(
      data.map(async (item) => {
        // 요청자 이름 조회
        const { data: requesterData } = await supabase
          .from("users")
          .select("name")
          .eq("id", item.requester_id)
          .single();

        // 수신자 이름 조회
        const { data: recipientData } = await supabase
          .from("users")
          .select("name")
          .eq("id", item.recipient_id)
          .single();

        return {
          ...item,
          requester_name: requesterData?.name || "알 수 없는 사용자",
          recipient_name: recipientData?.name || "알 수 없는 사용자",
        };
      })
    );

    return {
      success: true,
      data: requests,
    };
  } catch (error) {
    logger.error("데드라인 알림 조회 오류:", error);
    return {
      success: false,
      error: "데드라인 알림 조회 중 오류가 발생했습니다.",
    };
  }
}

// 모든 요청 조회 (새 요청 감지용)
export async function getAllUserRequests(userId: string): Promise<{
  success: boolean;
  error?: string;
  data?: WorkCooperationRequest[];
}> {
  try {
    logger.log("getAllUserRequests 호출됨 - userId:", userId);

    const { data, error } = await supabase
      .from("work_cooperation_requests")
      .select("*")
      .or(`requester_id.eq.${userId},recipient_id.eq.${userId}`)
      .order("created_at", { ascending: false });

    if (error) {
      logger.error("모든 요청 조회 오류:", error);
      return {
        success: false,
        error: `모든 요청 조회 중 오류가 발생했습니다: ${error.message}`,
      };
    }

    logger.log("조회된 전체 요청 수:", data?.length || 0);

    // 사용자 이름을 별도로 조회
    const requests = await Promise.all(
      data.map(async (item) => {
        // 요청자 이름 조회
        const { data: requesterData } = await supabase
          .from("users")
          .select("name")
          .eq("id", item.requester_id)
          .single();

        // 수신자 이름 조회
        const { data: recipientData } = await supabase
          .from("users")
          .select("name")
          .eq("id", item.recipient_id)
          .single();

        return {
          ...item,
          requester_name: requesterData?.name || "알 수 없는 사용자",
          recipient_name: recipientData?.name || "알 수 없는 사용자",
        };
      })
    );

    return {
      success: true,
      data: requests,
    };
  } catch (error) {
    logger.error("모든 요청 조회 오류:", error);
    return {
      success: false,
      error: "모든 요청 조회 중 오류가 발생했습니다.",
    };
  }
}

// 수신자 요청만 조회 (새 요청 감지용)
export async function getRecipientRequests(userId: string): Promise<{
  success: boolean;
  error?: string;
  data?: WorkCooperationRequest[];
}> {
  try {
    logger.log("getRecipientRequests 호출됨 - userId:", userId);

    const { data, error } = await supabase
      .from("work_cooperation_requests")
      .select("*")
      .eq("recipient_id", userId)
      .order("created_at", { ascending: false });

    if (error) {
      logger.error("수신자 요청 조회 오류:", error);
      return {
        success: false,
        error: `수신자 요청 조회 중 오류가 발생했습니다: ${error.message}`,
      };
    }

    logger.log("조회된 수신자 요청 수:", data?.length || 0);

    // 사용자 이름을 별도로 조회
    const requests = await Promise.all(
      data.map(async (item) => {
        // 요청자 이름 조회
        const { data: requesterData } = await supabase
          .from("users")
          .select("name")
          .eq("id", item.requester_id)
          .single();

        // 수신자 이름 조회
        const { data: recipientData } = await supabase
          .from("users")
          .select("name")
          .eq("id", item.recipient_id)
          .single();

        return {
          ...item,
          requester_name: requesterData?.name || "알 수 없는 사용자",
          recipient_name: recipientData?.name || "알 수 없는 사용자",
        };
      })
    );

    return {
      success: true,
      data: requests,
    };
  } catch (error) {
    logger.error("수신자 요청 조회 오류:", error);
    return {
      success: false,
      error: "수신자 요청 조회 중 오류가 발생했습니다.",
    };
  }
}

// 업무협조요청 수정
export async function updateWorkCooperationRequest(
  requestId: string,
  editData: EditWorkCooperationRequest,
  currentUserId: string
): Promise<{
  success: boolean;
  error?: string;
  data?: WorkCooperationRequest;
}> {
  try {
    logger.log("updateWorkCooperationRequest 호출됨:", {
      requestId,
      editData,
      currentUserId,
    });

    // 먼저 요청이 존재하는지 확인
    const { data: existingRequest, error: fetchError } = await supabase
      .from("work_cooperation_requests")
      .select("*")
      .eq("id", requestId)
      .single();

    if (fetchError || !existingRequest) {
      return {
        success: false,
        error: "요청을 찾을 수 없습니다.",
      };
    }

    // 권한 확인: 요청자만 수정 가능
    if (existingRequest.requester_id !== currentUserId) {
      return {
        success: false,
        error: "수정 권한이 없습니다. 요청자만 수정할 수 있습니다.",
      };
    }

    // 수정할 데이터 준비
    const updateData: any = {};
    
    if (editData.title) updateData.title = editData.title;
    if (editData.description) updateData.description = editData.description;
    if (editData.deadline) updateData.deadline = editData.deadline;
    if (editData.department) updateData.department = editData.department;
    if (editData.recipient_id) updateData.recipient_id = editData.recipient_id;
    
    updateData.updated_at = new Date().toISOString();

    logger.log("업데이트할 데이터:", updateData);

    // 데이터베이스 업데이트
    const { data, error } = await supabase
      .from("work_cooperation_requests")
      .update(updateData)
      .eq("id", requestId)
      .select("*")
      .single();

    if (error) {
      logger.error("업무협조요청 수정 오류:", error);
      return {
        success: false,
        error: "업무협조요청 수정 중 오류가 발생했습니다.",
      };
    }

    logger.log("업무협조요청 수정 성공:", data);

    return {
      success: true,
      data: data as WorkCooperationRequest,
    };
  } catch (error) {
    logger.error("업무협조요청 수정 오류:", error);
    return {
      success: false,
      error: "업무협조요청 수정 중 오류가 발생했습니다.",
    };
  }
}

