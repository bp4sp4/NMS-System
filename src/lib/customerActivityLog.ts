import { supabase, supabaseAdmin } from "./supabase";
import { logger } from "./logger";

export interface CustomerActivityLog {
  id?: string;
  customer_id: string;
  action: "CREATE" | "UPDATE" | "DELETE";
  actor_id: string;
  actor_name: string;
  actor_branch?: string;
  actor_team?: string;
  customer_data?: any;
  changed_fields?: any;
  created_at?: string;
}

/**
 * 고객 데이터의 모든 CRUD 작업을 로그에 기록하는 함수
 */
export const logCustomerActivity = async (logData: CustomerActivityLog) => {
  try {
    logger.log("로그 기록 시도:", {
      action: logData.action,
      customer_id: logData.customer_id,
      actor: logData.actor_name,
    });

    // API 엔드포인트를 통해 로그 기록 (서버 측에서 RLS 우회)
    const response = await fetch('/api/customer-activity-logs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(logData),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      logger.error("고객 활동 로그 기록 오류:", {
        status: response.status,
        statusText: response.statusText,
        error: errorData,
      });
      // 로그 실패는 치명적이지 않으므로 throw하지 않음
    } else {
      const result = await response.json().catch(() => ({}));
      logger.log("고객 활동 로그 기록 성공:", {
        action: logData.action,
        customer_id: logData.customer_id,
        actor: logData.actor_name,
        result,
      });
    }
  } catch (error) {
    logger.error("고객 활동 로그 기록 중 예외 발생:", error);
    // 로그 실패는 치명적이지 않으므로 throw하지 않음
  }
};

/**
 * CREATE 액션 로그
 */
export const logCustomerCreate = async (
  customerId: string,
  customerData: any,
  actorId: string,
  actorName: string,
  actorBranch?: string,
  actorTeam?: string
) => {
  await logCustomerActivity({
    customer_id: customerId,
    action: "CREATE",
    actor_id: actorId,
    actor_name: actorName,
    actor_branch: actorBranch,
    actor_team: actorTeam,
    customer_data: customerData,
  });
};

/**
 * UPDATE 액션 로그
 */
export const logCustomerUpdate = async (
  customerId: string,
  oldData: any,
  newData: any,
  actorId: string,
  actorName: string,
  actorBranch?: string,
  actorTeam?: string
) => {
  // 변경된 필드만 추출
  const changedFields: any = {};
  
  for (const key in newData) {
    if (oldData[key] !== newData[key]) {
      changedFields[key] = {
        old: oldData[key],
        new: newData[key],
      };
    }
  }

  await logCustomerActivity({
    customer_id: customerId,
    action: "UPDATE",
    actor_id: actorId,
    actor_name: actorName,
    actor_branch: actorBranch,
    actor_team: actorTeam,
    customer_data: newData,
    changed_fields: changedFields,
  });
};

/**
 * DELETE 액션 로그
 */
export const logCustomerDelete = async (
  customerId: string,
  customerData: any,
  actorId: string,
  actorName: string,
  actorBranch?: string,
  actorTeam?: string
) => {
  await logCustomerActivity({
    customer_id: customerId,
    action: "DELETE",
    actor_id: actorId,
    actor_name: actorName,
    actor_branch: actorBranch,
    actor_team: actorTeam,
    customer_data: customerData,
  });
};

/**
 * 고객 활동 로그 조회
 */
export const getCustomerActivityLogs = async (
  customerId?: string,
  limit: number = 100
): Promise<CustomerActivityLog[]> => {
  try {
    const client = supabaseAdmin || supabase;
    
    if (!client) {
      logger.error("Supabase client not available");
      return [];
    }

    let query = client
      .from("customers_activity_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (customerId) {
      query = query.eq("customer_id", customerId);
    }

    const { data, error } = await query;

    if (error) {
      logger.error("고객 활동 로그 조회 오류:", error);
      return [];
    }

    return data || [];
  } catch (error) {
    logger.error("고객 활동 로그 조회 중 예외 발생:", error);
    return [];
  }
};
