"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";
import { formatPhoneNumber } from "@/lib/utils";
import { useEffect, useState, useCallback } from "react";
import Header from "@/components/Navigation";
import { ThemeWrapper } from "@/components/ThemeWrapper";
import { useMaintenanceCheck } from "@/utils/maintenanceCheck";
import { updateInstitutionRequest, deleteInstitutionRequest, updateRequestStatus, retryInstitutionRequest } from "./actions";
import Pagination from "@/components/Pagination";

interface InstitutionRequest {
  id: string;
  institution: string;
  student_name: string;
  student_id: string;
  contact: string;
  request_content: string | null;
  institution_manager_id: string | null;
  matched_customer_id: string | null;
  matched_manager: string | null;
  matched_team_leader: string | null;
  is_processed_by_manager: boolean;
  is_confirmed_by_team_leader: boolean;
  manager_note: string | null;
  team_leader_note: string | null;
  processed_at: string | null;
  confirmed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface CustomerData {
  id: string;
  institution: string;
  customer_name: string;
  student_id: string;
  contact: string;
  manager: string;
  team: string;
}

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
  "이하은": "이하은",
  "이영조": "이하은",
  "이준구": "이하은",
  "김채완": "김채완",
  "조민서": "김채완",
  "김정현": "김채완",
  "배상욱": "배상욱",
  "박서연": "배상욱",
  "장윤희": "배상욱",
};

const getTeamLeader = (manager: string) => {
  if (!manager) return "-";
  return teamLeaderMap[manager.trim()] ?? "-";
};

const INSTITUTION_ALIAS_MAP: Record<string, string> = {
  "서울사이버평생교육원": "서사평",
  서사평: "서사평",
};

const normalizeInstitutionName = (value: string) => {
  if (!value) return "";
  const trimmedValue = value.trim();
  return INSTITUTION_ALIAS_MAP[trimmedValue] || trimmedValue;
};

export default function InstitutionRequestsPage() {
  const { user, isLoading } = useAuth();
  const [requests, setRequests] = useState<InstitutionRequest[]>([]);
  const [institution, setInstitution] = useState("");
  const [studentName, setStudentName] = useState("");
  const [studentId, setStudentId] = useState("");
  const [contact, setContact] = useState("");
  const [requestContent, setRequestContent] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [userInstitution, setUserInstitution] = useState<string | null>(null);
  const [isInstitutionManager, setIsInstitutionManager] = useState(false);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [editingRequestId, setEditingRequestId] = useState<string | null>(null);
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [noteRequestId, setNoteRequestId] = useState<string | null>(null);
  const [noteType, setNoteType] = useState<"manager" | "team_leader" | null>(null);
  const [noteText, setNoteText] = useState("");
  const [noteCheckStatus, setNoteCheckStatus] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // 교육원 담당자인지 확인 및 담당 기관 가져오기
  useEffect(() => {
    const fetchUserInstitution = async () => {
      if (!user?.id) return;

      try {
        const { data: userData } = await supabase
          .from("users")
          .select("is_institution_manager, is_admin, is_super_admin, name")
          .eq("id", user.id)
          .single();

        const baseManager = !!userData?.is_institution_manager;
        const admin = !!userData?.is_admin || !!userData?.is_super_admin;

        const { data: institutionData, error: institutionError } = await supabase
          .from("institution_managers")
          .select("institution")
          .eq("user_id", user.id)
          .maybeSingle();

      

        const hasInstitutionEntry = !!institutionData?.institution;
        const resolvedManager = baseManager || hasInstitutionEntry;

        setIsInstitutionManager(resolvedManager);
        setIsAdminUser(admin);

        if (resolvedManager) {
          const resolvedInstitution =
            institutionData?.institution || userData?.name || "";

          if (resolvedInstitution) {
            console.log("기관명 설정:", resolvedInstitution);
            setUserInstitution(resolvedInstitution);
            setInstitution(resolvedInstitution);
          } else {
            console.log("기관 데이터 없음");
            setUserInstitution(null);
            setInstitution("");
          }
        } else {
          setUserInstitution(null);
          setInstitution("");
        }
      } catch (error) {
        logger.error("사용자 기관 정보 조회 오류:", error);
        setIsInstitutionManager(false);
        setIsAdminUser(false);
        setUserInstitution(null);
        setInstitution("");
      }
    };

    fetchUserInstitution();
  }, [user]);

  // 요청 목록 가져오기
  const fetchRequests = useCallback(async () => {
    if (!user?.id) {
      setRequests([]);
      return;
    }

    try {
      console.log("fetchRequests 호출:", { 
        userId: user?.id, 
        isInstitutionManager, 
        isAdminUser, 
        userInstitution 
      });

      let query = supabase
        .from("institution_requests")
        .select("*")
        .order("created_at", { ascending: false });

      // 교육원 담당자인 경우 자신의 기관 요청만 (마스터/관리자는 전체 조회)
      if (isInstitutionManager && !isAdminUser && userInstitution) {
        console.log("기관 필터 적용:", userInstitution);
        // 정확한 기관명으로 필터링 (변환된 이름도 포함)
        const normalizedInstitution = normalizeInstitutionName(userInstitution);
        // 원본 기관명과 정규화된 기관명 모두 필터링
        if (userInstitution === normalizedInstitution) {
          query = query.eq("institution", userInstitution);
        } else {
          query = query.in("institution", [userInstitution, normalizedInstitution]);
        }
      } else if (isAdminUser) {
        // 관리자는 전체 조회
        console.log("전체 요청 조회 (관리자)");
      } else {
        // 일반 사용자(담당자/소속팀장)는 클라이언트에서 필터링
        console.log("전체 요청 조회 후 필터링 (담당자/소속팀장)");
      }

      const { data, error } = await query;

      if (error) {
        logger.error("요청 목록 조회 오류:", error);
        console.error("요청 목록 조회 오류 상세:", error);
        console.error("에러 코드:", error.code);
        console.error("에러 메시지:", error.message);
        console.error("에러 상세:", error.details);
        setRequests([]);
        return;
      }

      console.log("조회된 요청 데이터:", data);
      console.log("조회된 요청 데이터 개수:", data?.length || 0);

      // sales 데이터와 매칭
      if (data && data.length > 0) {
        const matchedRequests = await Promise.all(
          data.map(async (request) => {
            const normalizedRequestInstitution = normalizeInstitutionName(
              request.institution
            );
            // 이미 매칭된 경우 그대로 반환
            if (request.matched_customer_id && request.matched_manager) {
              return {
                ...request,
                institution: normalizedRequestInstitution,
              };
            }

            // sales 데이터에서 매칭 시도 (연락처 포맷팅 고려)
            // 모든 customers 데이터를 가져와서 클라이언트에서 매칭
            // 기관명 변환 고려 (서울사이버평생교육원 <-> 서사평)
            const institutionNames = [request.institution, normalizedRequestInstitution].filter(Boolean);
            const { data: allCustomers, error: customerError } = await supabase
              .from("customers")
              .select("id, institution, customer_name, student_id, contact, manager, team")
              .in("institution", institutionNames);

            if (customerError) {
              console.error("고객 데이터 조회 오류:", customerError);
              return request;
            }


            // 연락처 매칭 (포맷팅 무시하고 숫자만 비교)
            const requestContactNumbers = request.contact.replace(/\D/g, "");
            console.log(`매칭 시도: ${request.student_name} (${request.institution})`, {
              requestInstitution: request.institution,
              normalizedInstitution: normalizedRequestInstitution,
              customersCount: allCustomers?.length || 0
            });
            
            const customerData = allCustomers?.find((customer) => {
              // 기관명, 학생명, 학생ID, 연락처 모두 매칭
              const customerContactNumbers = (customer.contact || "").replace(/\D/g, "");
              const nameMatch = customer.customer_name === request.student_name;
              const idMatch = customer.student_id === request.student_id;
              const contactMatch = customerContactNumbers === requestContactNumbers;
              
              if (nameMatch && idMatch && contactMatch) {
                console.log("매칭 성공:", {
                  customer: customer.customer_name,
                  studentId: customer.student_id,
                  contact: customer.contact,
                  manager: customer.manager,
                  team: customer.team
                });
              }
              
              return nameMatch && idMatch && contactMatch;
            });

            if (customerData) {
              console.log("매칭된 고객 데이터:", customerData);
              // 매칭 정보 업데이트
              const teamLeader = getTeamLeader(customerData.manager || "");
              const updateData = {
                matched_customer_id: customerData.id,
                matched_manager: customerData.manager || null,
                matched_team_leader: teamLeader || null,
              };
              
              await supabase
                .from("institution_requests")
                .update(updateData)
                .eq("id", request.id);

              return {
                ...request,
                ...updateData,
                institution: normalizedRequestInstitution,
              };
            } else {
              console.log("매칭된 고객 데이터 없음", {
                requestInstitution: request.institution,
                studentName: request.student_name,
                studentId: request.student_id,
                contact: request.contact,
                customersChecked: allCustomers?.length || 0
              });
            }

            return {
              ...request,
              institution: normalizedRequestInstitution,
            };
          })
        );

        console.log("최종 매칭된 요청 목록:", matchedRequests);
        
        // 담당자/소속팀장인 경우 필터링 (관리자가 아닐 때만)
        let filteredMatchedRequests = matchedRequests;
        if (!isAdminUser && !isInstitutionManager && user?.name) {
          filteredMatchedRequests = matchedRequests.filter((request) => {
            // 담당자와 일치하는 경우
            if (request.matched_manager === user.name) {
              return true;
            }
            // 소속팀장과 일치하는 경우
            if (request.matched_team_leader === user.name) {
              return true;
            }
            return false;
          });
          console.log("담당자/소속팀장 필터링:", {
            totalCount: matchedRequests.length,
            filteredCount: filteredMatchedRequests.length,
            userName: user.name
          });
        }
        
        setRequests(
          filteredMatchedRequests.map((req) => ({
            ...req,
            institution: normalizeInstitutionName(req.institution),
          }))
        );
      } else {
        console.log("조회된 요청 데이터 없음");
        setRequests([]);
      }
    } catch (error) {
      logger.error("요청 목록 조회 오류:", error);
      console.error("요청 목록 조회 오류 상세:", error);
      setRequests([]);
    }
  }, [user, userInstitution, isInstitutionManager, isAdminUser]);

  useEffect(() => {
    // 사용자 정보가 로드된 후에만 요청 목록 가져오기
    if (user?.id) {
      fetchRequests();
    }
  }, [fetchRequests, user?.id]);

  // 요청 생성/수정
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!user?.id) {
      alert("로그인이 필요합니다.");
      return;
    }

    const finalInstitution = userInstitution || institution;
    const normalizedInstitution = normalizeInstitutionName(finalInstitution);

    if (!normalizedInstitution || !studentName || !studentId || !contact) {
      alert("필수 항목을 모두 입력해주세요.");
      return;
    }

    setIsSubmitting(true);

    try {
      const requestData = {
        institution: normalizedInstitution,
        student_name: studentName,
        student_id: studentId,
        contact: formatPhoneNumber(contact),
        request_content: requestContent || null,
        institution_manager_id: user.id, // 항상 현재 사용자 ID 저장 (수정/삭제 권한용)
      };

      if (editingRequestId) {
        // 수정 모드 - 서버 액션 사용
        const updateData = {
          institution: normalizedInstitution,
          student_name: studentName,
          student_id: studentId,
          contact: formatPhoneNumber(contact),
          request_content: requestContent || null,
        };
        
        console.log("수정 시도:", { 
          editingRequestId, 
          updateData, 
          userId: user?.id, 
          userName: user?.name
        });
        
        const result = await updateInstitutionRequest(
          editingRequestId,
          updateData,
          user.id
        );

        if (!result.success) {
          console.error("요청 수정 실패:", result.error);
          alert(`요청 수정에 실패했습니다: ${result.error}`);
          return;
        }

        console.log("수정 성공");
        alert("요청이 수정되었습니다.");
      } else {
        // 등록 모드
        const { error } = await supabase.from("institution_requests").insert(requestData);

        if (error) {
          logger.error("요청 생성 오류:", error);
          alert("요청 생성에 실패했습니다.");
          return;
        }

        alert("요청이 생성되었습니다.");
      }

      // 목록 새로고침
      await fetchRequests();
      // 데이터가 변경되면 첫 페이지로 리셋
      setCurrentPage(1);

      // 폼 초기화
      setInstitution(userInstitution || normalizedInstitution);
      setStudentName("");
      setStudentId("");
      setContact("");
      setRequestContent("");
      setEditingRequestId(null);
    } catch (error) {
      logger.error("요청 처리 오류:", error);
      alert("요청 처리 중 오류가 발생했습니다.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // 요청 수정 시작
  const handleEdit = (request: InstitutionRequest) => {
    setInstitution(request.institution);
    setStudentName(request.student_name);
    setStudentId(request.student_id);
    setContact(request.contact);
    setRequestContent(request.request_content || "");
    setEditingRequestId(request.id);
    
    // 폼으로 스크롤
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // 요청 삭제
  const handleDelete = async (requestId: string) => {
    if (!confirm("정말 이 요청을 삭제하시겠습니까?")) {
      return;
    }

    if (!user?.id) {
      alert("로그인이 필요합니다.");
      return;
    }

    try {
      console.log("삭제 시도:", { requestId, userId: user.id, userName: user.name });
      
      const result = await deleteInstitutionRequest(requestId, user.id);

      if (!result.success) {
        console.error("요청 삭제 실패:", result.error);
        alert(`요청 삭제에 실패했습니다: ${result.error}`);
        return;
      }

      console.log("삭제 성공");
      alert("요청이 삭제되었습니다.");
      await fetchRequests();

      // 삭제한 항목이 수정 중이었다면 폼 초기화
      if (editingRequestId === requestId) {
        setInstitution(userInstitution || "");
        setStudentName("");
        setStudentId("");
        setContact("");
        setRequestContent("");
        setEditingRequestId(null);
      }
    } catch (error) {
      console.error("요청 삭제 예외:", error);
      logger.error("요청 삭제 오류:", error);
      alert("요청 삭제 중 오류가 발생했습니다.");
    }
  };

  // 재요청 처리
  const handleRetry = async (request: InstitutionRequest) => {
    if (!confirm("이 요청을 재요청하시겠습니까?\n기존 요청을 복사하여 새 요청이 생성됩니다.")) {
      return;
    }

    if (!user?.id) {
      alert("로그인이 필요합니다.");
      return;
    }

    try {
      console.log("재요청 시도:", { requestId: request.id, userId: user.id });
      
      const result = await retryInstitutionRequest(request.id, user.id);

      if (!result.success) {
        console.error("재요청 실패:", result.error);
        alert(`재요청에 실패했습니다: ${result.error}`);
        return;
      }

      console.log("재요청 성공");
      alert("재요청이 생성되었습니다.");
      await fetchRequests();
      setCurrentPage(1);
    } catch (error) {
      console.error("재요청 예외:", error);
      logger.error("재요청 오류:", error);
      alert("재요청 중 오류가 발생했습니다.");
    }
  };

  // 폼 취소
  const handleCancel = () => {
    setInstitution(userInstitution || "");
    setStudentName("");
    setStudentId("");
    setContact("");
    setRequestContent("");
    setEditingRequestId(null);
  };

  // 담당자 처리 체크 (메모 입력 모달 열기)
  const handleManagerProcess = async (requestId: string) => {
    if (!user?.name) return;

    const request = requests.find((r) => r.id === requestId);
    if (!request || !request.matched_manager) return;

    // 담당자가 맞는지 확인
    if (request.matched_manager !== user.name) {
      alert("담당자만 처리할 수 있습니다.");
      return;
    }

    // 메모 입력 모달 열기
    setNoteRequestId(requestId);
    setNoteType("manager");
    setNoteText(request.manager_note || "");
    setNoteCheckStatus(request.is_processed_by_manager);
    setNoteModalOpen(true);
  };

  // 담당자 처리 및 메모 저장
  const handleManagerProcessSave = async () => {
    if (!noteRequestId || !user?.id || !user?.name) return;

    try {
      const request = requests.find((r) => r.id === noteRequestId);
      if (!request || !request.matched_manager) return;

      if (request.matched_manager !== user.name) {
        alert("담당자만 처리할 수 있습니다.");
        return;
      }

      // 메모와 체크박스 상태 저장
      const updatePayload: any = {
        manager_note: noteText.trim() || null,
      };
      
      // 체크박스 상태가 변경된 경우에만 업데이트
      // 메모만 저장하고 싶으면 체크박스 상태는 undefined로 보내지 않음
      const checkStatusChanged = request.is_processed_by_manager !== noteCheckStatus;
      if (checkStatusChanged) {
        updatePayload.is_processed_by_manager = noteCheckStatus;
        updatePayload.processed_at = noteCheckStatus ? new Date().toISOString() : null;
      }
      
      console.log("담당자 메모 저장:", {
        requestId: noteRequestId,
        userName: user.name,
        matchedManager: request.matched_manager,
        checkStatusChanged,
        updatePayload
      });

      // 체크박스 상태가 변경되었는지 확인 (체크박스를 클릭했을 때만)
      // 메모만 저장하고 싶으면 체크박스 상태는 변경하지 않음
      // 여기서는 메모만 저장하도록 수정
      
      const result = await updateRequestStatus(
        noteRequestId,
        updatePayload,
        user.id,
        user.name
      );

      if (!result.success) {
        alert("메모 저장에 실패했습니다: " + result.error);
        console.error("메모 저장 오류:", result.error);
        return;
      }

      setNoteModalOpen(false);
      setNoteRequestId(null);
      setNoteType(null);
      setNoteText("");
      setNoteCheckStatus(false);
      await fetchRequests();
    } catch (error) {
      logger.error("메모 저장 오류:", error);
      console.error("메모 저장 예외:", error);
      alert("메모 저장 중 오류가 발생했습니다.");
    }
  };

  // 소속팀장 확인 체크 (메모 입력 모달 열기)
  const handleTeamLeaderConfirm = async (requestId: string) => {
    if (!user?.name) return;

    const request = requests.find((r) => r.id === requestId);
    if (!request || !request.matched_team_leader) {
      alert("매칭된 소속팀장 정보가 없습니다.");
      return;
    }

    // 소속팀장이 맞는지 확인
    if (request.matched_team_leader !== user.name) {
      alert("소속팀장만 확인할 수 있습니다.");
      return;
    }

    // 메모 입력 모달 열기
    setNoteRequestId(requestId);
    setNoteType("team_leader");
    setNoteText(request.team_leader_note || "");
    setNoteCheckStatus(request.is_confirmed_by_team_leader);
    setNoteModalOpen(true);
  };

  // 소속팀장 확인 및 메모 저장
  const handleTeamLeaderConfirmSave = async () => {
    if (!noteRequestId || !user?.id || !user?.name) return;

    try {
      const request = requests.find((r) => r.id === noteRequestId);
      if (!request || !request.matched_team_leader) {
        alert("매칭된 소속팀장 정보가 없습니다.");
        return;
      }

      if (request.matched_team_leader !== user.name) {
        alert("소속팀장만 확인할 수 있습니다.");
        return;
      }

      // 메모와 체크박스 상태 저장
      const updatePayload: any = {
        team_leader_note: noteText.trim() || null,
      };
      
      // 체크박스 상태가 변경된 경우에만 업데이트
      // 메모만 저장하고 싶으면 체크박스 상태는 undefined로 보내지 않음
      const checkStatusChanged = request.is_confirmed_by_team_leader !== noteCheckStatus;
      if (checkStatusChanged) {
        updatePayload.is_confirmed_by_team_leader = noteCheckStatus;
        updatePayload.confirmed_at = noteCheckStatus ? new Date().toISOString() : null;
      }
      
      console.log("소속팀장 메모 저장:", {
        requestId: noteRequestId,
        userName: user.name,
        matchedTeamLeader: request.matched_team_leader,
        checkStatusChanged,
        updatePayload
      });

      const result = await updateRequestStatus(
        noteRequestId,
        updatePayload,
        user.id,
        user.name
      );

      if (!result.success) {
        alert("메모 저장에 실패했습니다: " + result.error);
        console.error("메모 저장 오류:", result.error);
        return;
      }

      setNoteModalOpen(false);
      setNoteRequestId(null);
      setNoteType(null);
      setNoteText("");
      setNoteCheckStatus(false);
      await fetchRequests();
    } catch (error) {
      logger.error("메모 저장 오류:", error);
      console.error("메모 저장 예외:", error);
      alert("메모 저장 중 오류가 발생했습니다.");
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">로딩 중...</p>
        </div>
      </div>
    );
  }

  // 교육원 담당자 또는 일반 회원만 접근 가능
  if (!user) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <p className="text-gray-600">로그인이 필요합니다.</p>
      </div>
    );
  }

  return (
    <ThemeWrapper>
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
        <Header />
        <div className="mx-auto px-4 py-8">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-6">
            교육원 요청
          </h1>

          <div className="flex flex-col lg:flex-row gap-6">
            {/* 왼쪽: 입력 폼 */}
            <div className="w-full lg:w-96 flex-shrink-0 bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 p-6">
              <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-4">
                {editingRequestId ? "요청 수정" : "요청 등록"}
              </h2>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    기관 <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={institution || ""}
                    onChange={(e) => {
                      // 교육원 담당자는 정규화하지 않고 원본 기관명 유지
                      if (userInstitution) {
                        setInstitution(e.target.value);
                      } else {
                        // 일반 사용자는 정규화 적용
                        setInstitution(normalizeInstitutionName(e.target.value));
                      }
                    }}
                    readOnly={!!userInstitution}
                    disabled={!!userInstitution}
                    className={`w-full px-3 py-2 text-base border border-gray-300 rounded-lg ${
                      userInstitution 
                        ? "bg-gray-100 text-black cursor-not-allowed" 
                        : "bg-white text-gray-900"
                    }`}
                    placeholder={userInstitution ? userInstitution : "기관명을 입력하세요"}
                    required
                  />
                  {userInstitution && (
                    <p className="mt-1 text-xs text-gray-500">
                      현재 기관: {userInstitution}
                    </p>
                  )}
                </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                      학생명 <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      className="w-full px-3 py-2 text-base border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                      학생ID <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={studentId}
                      onChange={(e) => setStudentId(e.target.value)}
                      className="w-full px-3 py-2 text-base border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                      연락처 <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={contact}
                      onChange={(e) => {
                        const formatted = formatPhoneNumber(e.target.value);
                        setContact(formatted);
                      }}
                      className="w-full px-3 py-2 text-base border border-gray-300 rounded-lg bg-gray-50 text-black placeholder:text-gray-400"
                      placeholder="010-1234-5678"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                      요청사항
                    </label>
                    <textarea
                      value={requestContent}
                      onChange={(e) => setRequestContent(e.target.value)}
                      rows={4}
                      className="w-full px-3 py-2 text-base border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="flex-1 px-4 py-2.5 text-base bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed font-medium"
                    >
                      {isSubmitting 
                        ? (editingRequestId ? "수정 중..." : "등록 중...") 
                        : (editingRequestId ? "수정" : "등록")}
                    </button>
                    {editingRequestId && (
                      <button
                        type="button"
                        onClick={handleCancel}
                        disabled={isSubmitting}
                        className="px-4 py-2.5 text-base bg-gray-300 text-gray-700 rounded-lg hover:bg-gray-400 disabled:opacity-50 disabled:cursor-not-allowed font-medium"
                      >
                        취소
                      </button>
                    )}
                  </div>
                </form>
              </div>

            {/* 오른쪽: 요청 목록 테이블 */}
            <div className="flex-1 min-w-0 bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden flex flex-col">
              <div className="overflow-x-auto min-w-full flex-1" style={{ maxHeight: 'calc(10 * 60px + 48px)', overflowY: 'auto' }}>
                <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-200" style={{ tableLayout: 'fixed', width: '100%' }}>
                  <thead className="bg-gray-50 dark:bg-gray-700 sticky top-0 z-10">
                    <tr>
                      <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap" style={{ width: '120px' }}>
                        기관
                      </th>
                      <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap" style={{ width: '120px' }}>
                        학생명
                      </th>
                      <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap" style={{ width: '130px' }}>
                        학생ID
                      </th>
                      <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap" style={{ width: '140px' }}>
                        연락처
                      </th>
                      <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap" style={{ width: '200px' }}>
                        요청사항
                      </th>
                      <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap" style={{ width: '150px' }}>
                        담당자
                      </th>
                      <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap" style={{ width: '150px' }}>
                        소속팀장
                      </th>
                      {isInstitutionManager && (
                        <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap" style={{ width: '100px' }}>
                          관리
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="bg-white dark:bg-gray-800 divide-y divide-gray-200 dark:divide-gray-200">
                    {requests.length === 0 ? (
                      <tr>
                        <td colSpan={isInstitutionManager ? 8 : 7} className="px-4 py-8 text-center text-gray-500 dark:text-gray-400">
                          {!isAdminUser && !isInstitutionManager && user?.name 
                            ? "담당하신 요청이 없습니다." 
                            : "등록된 요청이 없습니다."}
                        </td>
                      </tr>
                    ) : (
                      (() => {
                        const startIndex = (currentPage - 1) * pageSize;
                        const endIndex = startIndex + pageSize;
                        const paginatedRequests = requests.slice(startIndex, endIndex);
                        return paginatedRequests.map((request) => (
                        <tr key={request.id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3 whitespace-nowrap text-sm text-black text-center">
                            {request.institution}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-200 text-center">
                            {request.student_name}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-200 text-center">
                            {request.student_id}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-600 text-center">
                            {request.contact}
                          </td>
                          <td className="px-4 py-3 text-sm text-gray-900 dark:text-gray-200 text-center max-w-xs truncate" title={request.request_content || ""}>
                            {request.request_content || "-"}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-200 text-center">
                            <div className="flex flex-col items-center gap-1">
                              <div className="flex items-center justify-center gap-2">
                                <span>{request.matched_manager || "-"}</span>
                                {request.matched_manager && request.matched_manager === user?.name ? (
                                  <input
                                    type="checkbox"
                                    checked={request.is_processed_by_manager}
                                    onChange={() => handleManagerProcess(request.id)}
                                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                  />
                                ) : request.is_processed_by_manager ? (
                                  <span className="text-green-600">✓</span>
                                ) : null}
                              </div>
                              {request.manager_note && (
                                <span className="text-xs text-gray-500 dark:text-gray-400" title={request.manager_note}>
                                  📝 {request.manager_note.length > 20 ? request.manager_note.substring(0, 20) + "..." : request.manager_note}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-gray-200 text-center">
                            <div className="flex flex-col items-center gap-1">
                              <div className="flex items-center justify-center gap-2">
                                <span>{request.matched_team_leader || "-"}</span>
                                {request.matched_team_leader && request.matched_team_leader === user?.name ? (
                                  <input
                                    type="checkbox"
                                    checked={request.is_confirmed_by_team_leader}
                                    onChange={() => handleTeamLeaderConfirm(request.id)}
                                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                  />
                                ) : request.is_confirmed_by_team_leader ? (
                                  <span className="text-green-600">✓</span>
                                ) : null}
                              </div>
                              {request.team_leader_note && (
                                <span className="text-xs text-gray-500 dark:text-gray-400" title={request.team_leader_note}>
                                  📝 {request.team_leader_note.length > 20 ? request.team_leader_note.substring(0, 20) + "..." : request.team_leader_note}
                                </span>
                              )}
                            </div>
                          </td>
                          {isInstitutionManager && (
                            <td className="px-4 py-3 whitespace-nowrap text-sm text-center">
                              <div className="flex items-center justify-center gap-2">
                                <button
                                  onClick={() => handleEdit(request)}
                                  className="px-2 py-1 text-xs bg-blue-500 text-white rounded hover:bg-blue-600 transition-colors"
                                >
                                  수정
                                </button>
                                <button
                                  onClick={() => handleRetry(request)}
                                  className="px-2 py-1 text-xs bg-green-500 text-white rounded hover:bg-green-600 transition-colors"
                                  title="기존 요청을 복사하여 새 요청 생성"
                                >
                                  재요청
                                </button>
                                <button
                                  onClick={() => handleDelete(request.id)}
                                  className="px-2 py-1 text-xs bg-red-500 text-white rounded hover:bg-red-600 transition-colors"
                                >
                                  삭제
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                        ));
                      })()
                    )}
                  </tbody>
                </table>
              </div>
              {requests.length > 0 && (
                <div className="border-t border-gray-200 dark:border-gray-700 p-4">
                  <Pagination
                    currentPage={currentPage}
                    totalPages={Math.ceil(requests.length / pageSize)}
                    totalCount={requests.length}
                    pageSize={pageSize}
                    onPageChange={(page) => setCurrentPage(page)}
                    onPageSizeChange={(newPageSize) => {
                      setPageSize(newPageSize);
                      setCurrentPage(1);
                    }}
                    pageSizeOptions={[10, 20, 50, 100]}
                    showPageSizeSelector={true}
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 메모 입력 모달 */}
        {noteModalOpen && (
          <div className="fixed inset-0 bg-[#00000070] bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white dark:bg-gray-800 rounded-lg p-6 w-full max-w-md">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
                {noteType === "manager" ? "담당자 처리 메모" : "소속팀장 확인 메모"}
              </h3>
              <div className="mb-4">
                <label className="flex items-center gap-2 mb-3">
                  <input
                    type="checkbox"
                    checked={noteCheckStatus}
                    onChange={(e) => setNoteCheckStatus(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                  />
                  <span className="text-sm font-medium text-gray-900 dark:text-white">
                    {noteType === "manager" ? "처리 완료" : "확인 완료"}
                  </span>
                </label>
                <textarea
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  rows={4}
                  className="w-full px-3 py-2 text-base border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white"
                  placeholder="메모를 입력하세요..."
                />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    if (noteType === "manager") {
                      handleManagerProcessSave();
                    } else {
                      handleTeamLeaderConfirmSave();
                    }
                  }}
                  className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium"
                >
                  저장
                </button>
                <button
                  onClick={() => {
                    setNoteModalOpen(false);
                    setNoteRequestId(null);
                    setNoteType(null);
                    setNoteText("");
                    setNoteCheckStatus(false);
                  }}
                  className="flex-1 px-4 py-2 bg-gray-300 text-gray-700 rounded-lg hover:bg-gray-400 font-medium"
                >
                  취소
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </ThemeWrapper>
  );
}

