"use client";

import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Header from "@/components/Navigation";
import {
  getWorkCooperationRequests,
  createWorkCooperationRequest,
  respondToWorkCooperationRequest,
  updateWorkCooperationRequestStatus,
  getUsers,
  type WorkCooperationRequest,
  type CreateWorkCooperationRequest,
} from "@/lib/workCooperation";
import {
  Plus,
  Clock,
  CheckCircle,
  XCircle,
  Pause,
  Calendar,
  User,
  MessageSquare,
  Filter,
  Search,
  Eye,
  AlertTriangle,
  Timer,
} from "lucide-react";

export default function WorkCooperationPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [requests, setRequests] = useState<WorkCooperationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showResponseModal, setShowResponseModal] = useState(false);
  const [selectedRequest, setSelectedRequest] =
    useState<WorkCooperationRequest | null>(null);
  const [filter, setFilter] = useState<"all" | "sent" | "received">("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [deadlineFilter, setDeadlineFilter] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState("");

  // 새 요청 생성 상태
  const [newRequest, setNewRequest] = useState<
    Partial<CreateWorkCooperationRequest>
  >({
    title: "",
    description: "",
    deadline_start: "",
    deadline_end: "",
    recipient_id: "",
  });
  const [users, setUsers] = useState<
    Array<{ id: string; name: string; email: string }>
  >([]);
  const [creating, setCreating] = useState(false);

  // 응답 상태
  const [responseData, setResponseData] = useState({
    status: "approved" as "approved" | "rejected" | "on_hold",
    response_message: "",
  });
  const [responding, setResponding] = useState(false);

  useEffect(() => {
    if (isLoading) return;

    if (!user) {
      router.push("/auth/login");
      return;
    }

    loadData();
  }, [user, isLoading, router]);

  const loadData = async () => {
    if (!user) return;

    try {
      setLoading(true);
      const [requestsResult, usersResult] = await Promise.all([
        getWorkCooperationRequests(user.id),
        getUsers(),
      ]);

      if (requestsResult.success) {
        setRequests(requestsResult.data || []);
      }

      if (usersResult.success) {
        setUsers(usersResult.data || []);
      }
    } catch (error) {
      console.error("데이터 로드 오류:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateRequest = async () => {
    if (
      !user ||
      !newRequest.title ||
      !newRequest.description ||
      !newRequest.recipient_id
    ) {
      alert("모든 필드를 입력해주세요.");
      return;
    }

    try {
      setCreating(true);
      const result = await createWorkCooperationRequest({
        requester_id: user.id,
        recipient_id: newRequest.recipient_id!,
        title: newRequest.title!,
        description: newRequest.description!,
        deadline_start: newRequest.deadline_start!,
        deadline_end: newRequest.deadline_end!,
        status: "pending",
      });

      if (result.success) {
        alert("업무협조요청이 생성되었습니다.");
        setShowCreateModal(false);
        setNewRequest({
          title: "",
          description: "",
          deadline_start: "",
          deadline_end: "",
          recipient_id: "",
        });
        loadData();
      } else {
        alert(result.error || "요청 생성 중 오류가 발생했습니다.");
      }
    } catch (error) {
      console.error("요청 생성 오류:", error);
      alert("요청 생성 중 오류가 발생했습니다.");
    } finally {
      setCreating(false);
    }
  };

  const handleRespond = async () => {
    if (!selectedRequest || !responseData.response_message.trim()) {
      alert("응답 메시지를 입력해주세요.");
      return;
    }

    try {
      setResponding(true);
      const result = await respondToWorkCooperationRequest(selectedRequest.id, {
        status: responseData.status,
        response_message: responseData.response_message,
      });

      if (result.success) {
        alert("응답이 완료되었습니다.");
        setShowResponseModal(false);
        setSelectedRequest(null);
        setResponseData({ status: "approved", response_message: "" });
        loadData();
      } else {
        alert(result.error || "응답 처리 중 오류가 발생했습니다.");
      }
    } catch (error) {
      console.error("응답 처리 오류:", error);
      alert("응답 처리 중 오류가 발생했습니다.");
    } finally {
      setResponding(false);
    }
  };

  const handleStatusUpdate = async (
    requestId: string,
    status: "completed" | "on_hold" | "extended"
  ) => {
    if (!confirm("상태를 변경하시겠습니까?")) return;

    try {
      const result = await updateWorkCooperationRequestStatus(requestId, {
        status,
      });
      if (result.success) {
        alert("상태가 업데이트되었습니다.");
        loadData();
      } else {
        alert(result.error || "상태 업데이트 중 오류가 발생했습니다.");
      }
    } catch (error) {
      console.error("상태 업데이트 오류:", error);
      alert("상태 업데이트 중 오류가 발생했습니다.");
    }
  };

  const filteredRequests = requests.filter((request) => {
    // 필터링
    if (filter === "sent" && request.requester_id !== user?.id) return false;
    if (filter === "received" && request.recipient_id !== user?.id)
      return false;
    if (statusFilter !== "all" && request.status !== statusFilter) return false;

    // 데드라인 필터링
    if (deadlineFilter !== "all") {
      const deadlineStatus = getDeadlineStatus(request.deadline_end);
      if (deadlineFilter === "overdue" && deadlineStatus.status !== "overdue")
        return false;
      if (deadlineFilter === "urgent" && deadlineStatus.status !== "urgent")
        return false;
      if (deadlineFilter === "today" && deadlineStatus.status !== "today")
        return false;
      if (deadlineFilter === "normal" && deadlineStatus.status !== "normal")
        return false;
    }

    // 검색
    if (
      searchTerm &&
      !request.title.toLowerCase().includes(searchTerm.toLowerCase())
    )
      return false;

    return true;
  });

  const getStatusBadge = (status: string) => {
    const statusMap = {
      pending: { label: "대기중", color: "bg-yellow-100 text-yellow-800" },
      approved: { label: "승인됨", color: "bg-green-100 text-green-800" },
      rejected: { label: "거절됨", color: "bg-red-100 text-red-800" },
      on_hold: { label: "보류", color: "bg-gray-100 text-gray-800" },
      completed: { label: "완료", color: "bg-blue-100 text-blue-800" },
      extended: { label: "연장", color: "bg-purple-100 text-purple-800" },
    };

    const statusInfo = statusMap[status as keyof typeof statusMap] || {
      label: status,
      color: "bg-gray-100 text-gray-800",
    };

    return (
      <span
        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${statusInfo.color}`}
      >
        {statusInfo.label}
      </span>
    );
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("ko-KR", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  // 데드라인 상태 계산
  const getDeadlineStatus = (deadlineEnd: string) => {
    const now = new Date();
    const deadline = new Date(deadlineEnd);
    const diffTime = deadline.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      return {
        status: "overdue",
        days: Math.abs(diffDays),
        color: "text-red-600",
        bgColor: "bg-red-50",
      };
    } else if (diffDays === 0) {
      return {
        status: "today",
        days: 0,
        color: "text-orange-600",
        bgColor: "bg-orange-50",
      };
    } else if (diffDays <= 3) {
      return {
        status: "urgent",
        days: diffDays,
        color: "text-yellow-600",
        bgColor: "bg-yellow-50",
      };
    } else {
      return {
        status: "normal",
        days: diffDays,
        color: "text-gray-600",
        bgColor: "bg-gray-50",
      };
    }
  };

  // 데드라인 배지 컴포넌트
  const DeadlineBadge = ({ deadlineEnd }: { deadlineEnd: string }) => {
    const deadlineStatus = getDeadlineStatus(deadlineEnd);

    const getBadgeContent = () => {
      switch (deadlineStatus.status) {
        case "overdue":
          return (
            <div className="flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" />
              <span>마감됨 ({deadlineStatus.days}일 전)</span>
            </div>
          );
        case "today":
          return (
            <div className="flex items-center gap-1">
              <Timer className="w-3 h-3" />
              <span>오늘 마감</span>
            </div>
          );
        case "urgent":
          return (
            <div className="flex items-center gap-1">
              <Clock className="w-3 h-3" />
              <span>{deadlineStatus.days}일 남음</span>
            </div>
          );
        default:
          return (
            <div className="flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              <span>{deadlineStatus.days}일 남음</span>
            </div>
          );
      }
    };

    return (
      <span
        className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${deadlineStatus.color} ${deadlineStatus.bgColor}`}
      >
        {getBadgeContent()}
      </span>
    );
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">로딩 중...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* 헤더 */}
        <div className="mb-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">업무협조요청</h1>
              <p className="text-gray-600 mt-2">
                팀원들과 업무협조요청을 주고받으세요.
              </p>
            </div>
            <button
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
            >
              <Plus className="w-4 h-4 mr-2" />새 요청하기
            </button>
          </div>
        </div>

        {/* 데드라인 임박 알림 */}
        {(() => {
          const urgentRequests = requests.filter((request) => {
            // 완료된 요청은 제외
            if (request.status === "completed") return false;

            const deadlineStatus = getDeadlineStatus(request.deadline_end);
            return (
              deadlineStatus.status === "overdue" ||
              deadlineStatus.status === "today" ||
              deadlineStatus.status === "urgent"
            );
          });

          if (urgentRequests.length === 0) return null;

          return (
            <div className="bg-orange-50 border border-orange-200 rounded-lg p-4 mb-6">
              <div className="flex items-center gap-2 mb-3">
                <AlertTriangle className="w-5 h-5 text-orange-600" />
                <h3 className="text-lg font-medium text-orange-900">
                  데드라인 임박 알림
                </h3>
              </div>
              <div className="space-y-2">
                {urgentRequests.slice(0, 3).map((request) => {
                  const deadlineStatus = getDeadlineStatus(
                    request.deadline_end
                  );
                  return (
                    <div
                      key={request.id}
                      className="flex items-center justify-between p-3 bg-white rounded-md border border-orange-200"
                    >
                      <div className="flex items-center gap-3">
                        <DeadlineBadge deadlineEnd={request.deadline_end} />
                        <div>
                          <p className="font-medium text-gray-900">
                            {request.title}
                          </p>
                          <p className="text-sm text-gray-600">
                            {request.requester_id === user?.id
                              ? "받는 사람"
                              : "보낸 사람"}
                            :{" "}
                            {request.requester_id === user?.id
                              ? request.recipient_name
                              : request.requester_name}
                          </p>
                        </div>
                      </div>
                      <div className="text-sm text-gray-500">
                        마감: {formatDate(request.deadline_end)}
                      </div>
                    </div>
                  );
                })}
                {urgentRequests.length > 3 && (
                  <p className="text-sm text-orange-700 text-center">
                    외 {urgentRequests.length - 3}개의 요청이 더 있습니다.
                  </p>
                )}
              </div>
            </div>
          );
        })()}

        {/* 필터 및 검색 */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mb-6">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex gap-2">
              <button
                onClick={() => setFilter("all")}
                className={`px-3 py-1 rounded-md text-sm font-medium ${
                  filter === "all"
                    ? "bg-blue-100 text-blue-700"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                전체
              </button>
              <button
                onClick={() => setFilter("sent")}
                className={`px-3 py-1 rounded-md text-sm font-medium ${
                  filter === "sent"
                    ? "bg-blue-100 text-blue-700"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                보낸 요청
              </button>
              <button
                onClick={() => setFilter("received")}
                className={`px-3 py-1 rounded-md text-sm font-medium ${
                  filter === "received"
                    ? "bg-blue-100 text-blue-700"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                받은 요청
              </button>
            </div>

            <div className="flex gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="border border-gray-300 rounded-md px-3 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">모든 상태</option>
                <option value="pending">대기중</option>
                <option value="approved">승인됨</option>
                <option value="rejected">거절됨</option>
                <option value="on_hold">보류</option>
                <option value="completed">완료</option>
                <option value="extended">연장</option>
              </select>

              <select
                value={deadlineFilter}
                onChange={(e) => setDeadlineFilter(e.target.value)}
                className="border border-gray-300 rounded-md px-3 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">모든 데드라인</option>
                <option value="overdue">마감됨</option>
                <option value="today">오늘 마감</option>
                <option value="urgent">3일 이내</option>
                <option value="normal">여유 있음</option>
              </select>
            </div>

            <div className="flex-1">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                <input
                  type="text"
                  placeholder="요청 제목으로 검색..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>
        </div>

        {/* 요청 목록 */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200">
          {loading ? (
            <div className="p-8 text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
              <p className="text-gray-500">로딩 중...</p>
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className="p-8 text-center">
              <MessageSquare className="w-12 h-12 text-gray-400 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">
                요청이 없습니다
              </h3>
              <p className="text-gray-500">
                {filter === "sent"
                  ? "보낸 요청이 없습니다."
                  : filter === "received"
                  ? "받은 요청이 없습니다."
                  : "업무협조요청이 없습니다."}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-gray-200">
              {filteredRequests.map((request) => (
                <div key={request.id} className="p-6 hover:bg-gray-50">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-2 flex-wrap">
                        <h3 className="text-lg font-medium text-gray-900">
                          {request.title}
                        </h3>
                        {getStatusBadge(request.status)}
                        <DeadlineBadge deadlineEnd={request.deadline_end} />
                      </div>

                      <p className="text-gray-600 mb-3">
                        {request.description}
                      </p>

                      <div className="flex flex-wrap gap-4 text-sm text-gray-500">
                        <div className="flex items-center gap-1">
                          <User className="w-4 h-4" />
                          <span>
                            {request.requester_id === user.id
                              ? "받는 사람"
                              : "보낸 사람"}
                            :{" "}
                            {request.requester_id === user.id
                              ? request.recipient_name
                              : request.requester_name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Calendar className="w-4 h-4" />
                          <span>
                            기간: {formatDate(request.deadline_start)} ~{" "}
                            {formatDate(request.deadline_end)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Clock className="w-4 h-4" />
                          <span>생성일: {formatDate(request.created_at)}</span>
                        </div>
                      </div>

                      {request.response_message && (
                        <div className="mt-3 p-3 bg-gray-50 rounded-md">
                          <p className="text-sm text-gray-700">
                            <strong>응답:</strong> {request.response_message}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 ml-4">
                      {request.recipient_id === user.id &&
                        request.status === "pending" && (
                          <button
                            onClick={() => {
                              setSelectedRequest(request);
                              setShowResponseModal(true);
                            }}
                            className="inline-flex items-center px-3 py-1 border border-gray-300 text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50"
                          >
                            <MessageSquare className="w-4 h-4 mr-1" />
                            응답
                          </button>
                        )}

                      {request.status === "approved" && (
                        <div className="flex gap-1">
                          <button
                            onClick={() =>
                              handleStatusUpdate(request.id, "completed")
                            }
                            className="inline-flex items-center px-2 py-1 text-xs font-medium rounded text-green-700 bg-green-100 hover:bg-green-200"
                          >
                            <CheckCircle className="w-3 h-3 mr-1" />
                            완료
                          </button>
                          <button
                            onClick={() =>
                              handleStatusUpdate(request.id, "on_hold")
                            }
                            className="inline-flex items-center px-2 py-1 text-xs font-medium rounded text-gray-700 bg-gray-100 hover:bg-gray-200"
                          >
                            <Pause className="w-3 h-3 mr-1" />
                            보류
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 새 요청 생성 모달 */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-20 mx-auto p-5 border w-96 shadow-lg rounded-md bg-white">
            <div className="mt-3">
              <h3 className="text-lg font-medium text-gray-900 mb-4">
                새 업무협조요청
              </h3>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    수신자
                  </label>
                  <select
                    value={newRequest.recipient_id || ""}
                    onChange={(e) =>
                      setNewRequest({
                        ...newRequest,
                        recipient_id: e.target.value,
                      })
                    }
                    className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">수신자를 선택하세요</option>
                    {users
                      .filter((u) => u.id !== user?.id)
                      .map((user) => (
                        <option key={user.id} value={user.id}>
                          {user.name} ({user.email})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    제목
                  </label>
                  <input
                    type="text"
                    value={newRequest.title || ""}
                    onChange={(e) =>
                      setNewRequest({ ...newRequest, title: e.target.value })
                    }
                    className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="요청 제목을 입력하세요"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    설명
                  </label>
                  <textarea
                    value={newRequest.description || ""}
                    onChange={(e) =>
                      setNewRequest({
                        ...newRequest,
                        description: e.target.value,
                      })
                    }
                    rows={4}
                    className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="요청 내용을 상세히 입력하세요"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      시작일
                    </label>
                    <input
                      type="date"
                      value={newRequest.deadline_start || ""}
                      onChange={(e) =>
                        setNewRequest({
                          ...newRequest,
                          deadline_start: e.target.value,
                        })
                      }
                      className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      마감일
                    </label>
                    <input
                      type="date"
                      value={newRequest.deadline_end || ""}
                      onChange={(e) =>
                        setNewRequest({
                          ...newRequest,
                          deadline_end: e.target.value,
                        })
                      }
                      className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-3 mt-6">
                <button
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 border border-gray-300 text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50"
                >
                  취소
                </button>
                <button
                  onClick={handleCreateRequest}
                  disabled={creating}
                  className="px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50"
                >
                  {creating ? "생성 중..." : "생성"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 응답 모달 */}
      {showResponseModal && selectedRequest && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-20 mx-auto p-5 border w-96 shadow-lg rounded-md bg-white">
            <div className="mt-3">
              <h3 className="text-lg font-medium text-gray-900 mb-4">
                요청 응답
              </h3>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    응답
                  </label>
                  <select
                    value={responseData.status}
                    onChange={(e) =>
                      setResponseData({
                        ...responseData,
                        status: e.target.value as any,
                      })
                    }
                    className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="approved">승인</option>
                    <option value="rejected">거절</option>
                    <option value="on_hold">보류</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    응답 메시지
                  </label>
                  <textarea
                    value={responseData.response_message}
                    onChange={(e) =>
                      setResponseData({
                        ...responseData,
                        response_message: e.target.value,
                      })
                    }
                    rows={4}
                    className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="응답 메시지를 입력하세요"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 mt-6">
                <button
                  onClick={() => setShowResponseModal(false)}
                  className="px-4 py-2 border border-gray-300 text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50"
                >
                  취소
                </button>
                <button
                  onClick={handleRespond}
                  disabled={responding}
                  className="px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50"
                >
                  {responding ? "처리 중..." : "응답"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
