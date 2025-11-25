import { supabase, supabaseAdmin } from "./supabase";
import { logger } from "./logger";

export interface CustomerEditLog {
  id?: string;
  customer_id: string;
  edited_by: string;
  edited_by_name: string;
  edited_by_branch?: string;
  edited_by_team?: string;
  edited_fields?: Record<string, { old: any; new: any }>;
  previous_value?: any;
  new_value?: any;
  edited_at?: string;
  created_at?: string;
}

/**
 * 고객 수정 로그 기록
 */
export const logCustomerEdit = async (
  customerId: string,
  oldData: any,
  newData: any,
  editorId: string,
  editorName: string,
  editorBranch?: string,
  editorTeam?: string
) => {
  try {
    // oldData나 newData가 없으면 로그 기록하지 않음
    if (!oldData || !newData) {
      logger.log("oldData 또는 newData가 없어 로그를 기록하지 않습니다.", {
        customer_id: customerId,
        hasOldData: !!oldData,
        hasNewData: !!newData,
      });
      return;
    }

    // 변경된 필드만 추출
    const editedFields: Record<string, { old: any; new: any }> = {};
    
    // newData의 모든 키를 순회하면서 oldData와 비교
    for (const key in newData) {
      // id, created_at, updated_at 같은 메타 필드는 제외
      if (key === "id" || key === "created_at" || key === "updated_at") {
        continue;
      }

      const oldValue = oldData[key];
      const newValue = newData[key];
      
      // null, undefined, 빈 문자열을 동일하게 처리
      const normalizeValue = (val: any) => {
        if (val === null || val === undefined || val === "") return null;
        if (typeof val === "string") return val.trim();
        if (typeof val === "number") return val;
        return val;
      };
      
      const normalizedOld = normalizeValue(oldValue);
      const normalizedNew = normalizeValue(newValue);
      
      // 값이 실제로 변경된 경우만 기록
      if (normalizedOld !== normalizedNew) {
        editedFields[key] = {
          old: oldValue ?? null,
          new: newValue ?? null,
        };
      }
    }

    // 변경된 필드가 없으면 로그 기록하지 않음
    if (Object.keys(editedFields).length === 0) {
      logger.log("변경된 필드가 없어 로그를 기록하지 않습니다.", {
        customer_id: customerId,
        oldData_keys: Object.keys(oldData || {}),
        newData_keys: Object.keys(newData || {}),
      });
      return;
    }

    logger.log("변경된 필드 발견:", {
      customer_id: customerId,
      edited_fields: Object.keys(editedFields),
    });

    const logData: CustomerEditLog = {
      customer_id: customerId,
      edited_by: editorId,
      edited_by_name: editorName,
      edited_by_branch: editorBranch,
      edited_by_team: editorTeam,
      edited_fields: editedFields,
      previous_value: oldData,
      new_value: newData,
    };

    logger.log("고객 수정 로그 기록 시도:", {
      customer_id: customerId,
      editor: editorName,
      edited_fields_count: Object.keys(editedFields).length,
    });

    // API 엔드포인트를 통해 로그 기록 (서버 측에서 RLS 우회)
    const response = await fetch('/api/customer-edit-logs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(logData),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      logger.error("고객 수정 로그 기록 오류:", {
        status: response.status,
        statusText: response.statusText,
        error: errorData,
      });
      // 로그 실패는 치명적이지 않으므로 throw하지 않음
    } else {
      const result = await response.json().catch(() => ({}));
      logger.log("고객 수정 로그 기록 성공:", {
        customer_id: customerId,
        editor: editorName,
        result,
      });
    }
  } catch (error) {
    logger.error("고객 수정 로그 기록 중 예외 발생:", error);
    // 로그 실패는 치명적이지 않으므로 throw하지 않음
  }
};

/**
 * 고객 수정 로그 조회
 */
export const getCustomerEditLogs = async (
  customerId?: string,
  limit: number = 100
): Promise<CustomerEditLog[]> => {
  try {
    const client = supabaseAdmin || supabase;
    
    if (!client) {
      logger.error("Supabase client not available");
      return [];
    }

    let query = client
      .from("customer_edit_logs")
      .select("*")
      .order("edited_at", { ascending: false })
      .limit(limit);

    if (customerId) {
      query = query.eq("customer_id", customerId);
    }

    const { data, error } = await query;

    if (error) {
      logger.error("고객 수정 로그 조회 오류:", error);
      return [];
    }

    return data || [];
  } catch (error) {
    logger.error("고객 수정 로그 조회 중 예외 발생:", error);
    return [];
  }
};

