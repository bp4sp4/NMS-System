"use client";

import React, { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthContext";
import Header from "@/components/Navigation";
import DeadlineAlert from "@/components/DeadlineAlert";
import {
  getWorkCooperationRequests,
  createWorkCooperationRequest,
  respondToWorkCooperationRequest,
  updateWorkCooperationRequestStatus,
  getUsers,
  type WorkCooperationRequest,
  type CreateWorkCooperationRequest,
} from "@/lib/workCooperation";
import styles from "./page.module.css";

interface User {
  id: string;
  name: string;
  email: string;
}

export default function WorkCooperationPage() {
  const { user } = useAuth();
  const [requests, setRequests] = useState<WorkCooperationRequest[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedRequest, setSelectedRequest] =
    useState<WorkCooperationRequest | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);

  // 폼 상태
  const [formData, setFormData] = useState({
    title: "",
    recipient_id: "",
    deadline_start: "",
    deadline_end: "",
    description: "",
  });

  // 데이터 로드
  useEffect(() => {
    if (user) {
      loadWorkCooperationRequests();
      loadUsers();
    }
  }, [user]);

  const loadWorkCooperationRequests = async () => {
    if (!user) return;

    try {
      setLoading(true);
      const result = await getWorkCooperationRequests(user.id);
      if (result.success && result.data) {
        setRequests(result.data);
      } else {
        console.error("업무협조요청 로드 실패:", result.error);
      }
    } catch (error) {
      console.error("업무협조요청 데이터 로드 오류:", error);
    } finally {
      setLoading(false);
    }
  };

  const loadUsers = async () => {
    try {
      const result = await getUsers();
      if (result.success && result.data) {
        setUsers(result.data);
      }
    } catch (error) {
      console.error("사용자 목록 로드 오류:", error);
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString("ko-KR", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case "pending":
        return "대기중";
      case "approved":
        return "승인";
      case "rejected":
        return "거절";
      case "on_hold":
        return "보류";
      default:
        return status;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "pending":
        return "#ffc107";
      case "approved":
        return "#28a745";
      case "rejected":
        return "#dc3545";
      case "on_hold":
        return "#6c757d";
      default:
        return "#6c757d";
    }
  };

  const getDaysUntilDeadline = (deadlineEnd: string) => {
    const now = new Date();
    const deadline = new Date(deadlineEnd);
    const diffTime = deadline.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays;
  };

  const getDeadlineAlert = (deadlineEnd: string) => {
    const daysLeft = getDaysUntilDeadline(deadlineEnd);
    if (daysLeft <= 0) return { text: "마감됨", color: "#dc3545" };
    if (daysLeft <= 2) return { text: `${daysLeft}일 남음`, color: "#dc3545" };
    if (daysLeft <= 3) return { text: `${daysLeft}일 남음`, color: "#ffc107" };
    return { text: `${daysLeft}일 남음`, color: "#28a745" };
  };

  const handleRequestClick = (request: WorkCooperationRequest) => {
    setSelectedRequest(request);
    setShowDetailModal(true);
  };

  const handleCreateRequest = () => {
    setShowCreateModal(true);
  };

  const handleFormChange = (
    e: React.ChangeEvent<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    try {
      const requestData: CreateWorkCooperationRequest = {
        requester_id: user.id,
        recipient_id: formData.recipient_id,
        title: formData.title,
        description: formData.description,
        deadline_start: formData.deadline_start,
        deadline_end: formData.deadline_end,
        status: "pending",
      };

      const result = await createWorkCooperationRequest(requestData);
      if (result.success) {
        setShowCreateModal(false);
        setFormData({
          title: "",
          recipient_id: "",
          deadline_start: "",
          deadline_end: "",
          description: "",
        });
        loadWorkCooperationRequests();
        alert("📤 업무협조요청이 성공적으로 전송되었습니다!");

        // 브라우저 알림도 표시
        if ((window as any).showStatusChangeNotification) {
          (window as any).showStatusChangeNotification(
            requestData.title,
            "pending",
            "요청을 전송했습니다"
          );
        }
      } else {
        alert(`요청 전송 실패: ${result.error}`);
      }
    } catch (error) {
      console.error("요청 전송 오류:", error);
      alert("요청 전송 중 오류가 발생했습니다.");
    }
  };

  const handleResponse = async (
    requestId: string,
    status: "approved" | "rejected" | "on_hold",
    message?: string
  ) => {
    try {
      const result = await respondToWorkCooperationRequest(requestId, {
        status,
        response_message: message,
      });

      if (result.success) {
        setShowDetailModal(false);
        loadWorkCooperationRequests();

        // 상태별 알림 메시지
        let alertMessage = "";
        let actionMessage = "";
        switch (status) {
          case "approved":
            alertMessage = "✅ 업무협조요청을 승인했습니다!";
            actionMessage = "승인했습니다";
            break;
          case "rejected":
            alertMessage = "❌ 업무협조요청을 거절했습니다.";
            actionMessage = "거절했습니다";
            break;
          case "on_hold":
            alertMessage = "⏸️ 업무협조요청을 보류했습니다.";
            actionMessage = "보류했습니다";
            break;
          default:
            alertMessage = "응답이 성공적으로 전송되었습니다.";
            actionMessage = "응답했습니다";
        }
        alert(alertMessage);

        // 브라우저 알림도 표시
        if ((window as any).showStatusChangeNotification && selectedRequest) {
          (window as any).showStatusChangeNotification(
            selectedRequest.title,
            status,
            actionMessage
          );
        }
      } else {
        alert(`응답 전송 실패: ${result.error}`);
      }
    } catch (error) {
      console.error("응답 전송 오류:", error);
      alert("응답 전송 중 오류가 발생했습니다.");
    }
  };

  const handleStatusUpdate = async (
    requestId: string,
    newStatus: "completed" | "on_hold" | "extended"
  ) => {
    try {
      console.log("상태 업데이트 호출:", requestId, newStatus);

      const result = await updateWorkCooperationRequestStatus(requestId, {
        status: newStatus,
      });

      if (result.success) {
        setShowDetailModal(false);
        loadWorkCooperationRequests();

        // 상태별 알림 메시지
        let alertMessage = "";
        let actionMessage = "";
        switch (newStatus) {
          case "completed":
            alertMessage = "🎉 업무협조요청을 완료 처리했습니다!";
            actionMessage = "완료 처리했습니다";
            break;
          case "on_hold":
            alertMessage = "⏸️ 업무협조요청을 보류 상태로 변경했습니다.";
            actionMessage = "보류 상태로 변경했습니다";
            break;
          case "extended":
            alertMessage = "⏰ 업무협조요청을 연장 처리했습니다.";
            actionMessage = "연장 처리했습니다";
            break;
          default:
            alertMessage = "상태가 성공적으로 업데이트되었습니다.";
            actionMessage = "상태를 업데이트했습니다";
        }
        alert(alertMessage);

        // 브라우저 알림도 표시
        if ((window as any).showStatusChangeNotification && selectedRequest) {
          (window as any).showStatusChangeNotification(
            selectedRequest.title,
            newStatus,
            actionMessage
          );
        }
      } else {
        alert(`상태 업데이트 실패: ${result.error}`);
      }
    } catch (error) {
      console.error("상태 업데이트 오류:", error);
      alert("상태 업데이트 중 오류가 발생했습니다.");
    }
  };

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.loading}>데이터를 불러오는 중...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <div className={styles.container}>
        {/* 헤더 */}
        <div className={styles.header}>
          <div>
            <h1 className={styles.title}>업무협조요청</h1>
            <p className={styles.subtitle}>팀원들과의 업무 협조를 관리하세요</p>
          </div>
          <div className={styles.headerActions}>
            {user && <DeadlineAlert userId={user.id} />}
            <button
              className={styles.createButton}
              onClick={handleCreateRequest}
            >
              <span>+ 새 요청</span>
            </button>
          </div>
        </div>

        {/* 요청 목록 */}
        <div className={styles.requestsSection}>
          {requests.length === 0 ? (
            <div className={styles.emptyState}>
              <p>업무협조요청이 없습니다.</p>
              <button
                className={styles.createFirstButton}
                onClick={handleCreateRequest}
              >
                첫 번째 요청 만들기
              </button>
            </div>
          ) : (
            <div className={styles.requestsGrid}>
              {requests.map((request) => {
                const deadlineAlert = getDeadlineAlert(request.deadline_end);
                return (
                  <div
                    key={request.id}
                    className={styles.requestCard}
                    onClick={() => handleRequestClick(request)}
                  >
                    <div className={styles.requestHeader}>
                      <h3 className={styles.requestTitle}>{request.title}</h3>
                      <div
                        className={styles.requestStatus}
                        style={{
                          backgroundColor: getStatusColor(request.status),
                        }}
                      >
                        {getStatusText(request.status)}
                      </div>
                    </div>

                    <div className={styles.requestInfo}>
                      <div className={styles.requestMeta}>
                        <span className={styles.requestLabel}>요청자:</span>
                        <span>{request.requester_name || "알 수 없음"}</span>
                      </div>
                      <div className={styles.requestMeta}>
                        <span className={styles.requestLabel}>수신자:</span>
                        <span>{request.recipient_name || "알 수 없음"}</span>
                      </div>
                      <div className={styles.requestMeta}>
                        <span className={styles.requestLabel}>마감일:</span>
                        <span>{formatDate(request.deadline_end)}</span>
                      </div>
                    </div>

                    <div className={styles.requestDescription}>
                      {request.description.length > 100
                        ? `${request.description.substring(0, 100)}...`
                        : request.description}
                    </div>

                    <div className={styles.requestFooter}>
                      <div
                        className={styles.deadlineAlert}
                        style={{ color: deadlineAlert.color }}
                      >
                        {deadlineAlert.text}
                      </div>
                      <div className={styles.requestDate}>
                        {formatDate(request.created_at)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 상세 모달 */}
        {showDetailModal && selectedRequest && (
          <div
            className={styles.modalOverlay}
            onClick={() => setShowDetailModal(false)}
          >
            <div
              className={styles.modalContent}
              onClick={(e) => e.stopPropagation()}
            >
              <div className={styles.modalHeader}>
                <h2>{selectedRequest.title}</h2>
                <button
                  className={styles.closeButton}
                  onClick={() => setShowDetailModal(false)}
                >
                  ×
                </button>
              </div>

              <div className={styles.modalBody}>
                <div className={styles.detailSection}>
                  <h3>요청 정보</h3>
                  <div className={styles.detailGrid}>
                    <div className={styles.detailItem}>
                      <span className={styles.detailLabel}>요청자:</span>
                      <span>
                        {selectedRequest.requester_name || "알 수 없음"}
                      </span>
                    </div>
                    <div className={styles.detailItem}>
                      <span className={styles.detailLabel}>수신자:</span>
                      <span>
                        {selectedRequest.recipient_name || "알 수 없음"}
                      </span>
                    </div>
                    <div className={styles.detailItem}>
                      <span className={styles.detailLabel}>시작일:</span>
                      <span>{formatDate(selectedRequest.deadline_start)}</span>
                    </div>
                    <div className={styles.detailItem}>
                      <span className={styles.detailLabel}>마감일:</span>
                      <span>{formatDate(selectedRequest.deadline_end)}</span>
                    </div>
                    <div className={styles.detailItem}>
                      <span className={styles.detailLabel}>상태:</span>
                      <span
                        className={styles.statusBadge}
                        style={{
                          backgroundColor: getStatusColor(
                            selectedRequest.status
                          ),
                        }}
                      >
                        {getStatusText(selectedRequest.status)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className={styles.detailSection}>
                  <h3>요청 내용</h3>
                  <div className={styles.descriptionBox}>
                    {selectedRequest.description}
                  </div>
                </div>

                {selectedRequest.response_message && (
                  <div className={styles.detailSection}>
                    <h3>응답 내용</h3>
                    <div className={styles.responseBox}>
                      {selectedRequest.response_message}
                    </div>
                  </div>
                )}
              </div>

              <div className={styles.modalFooter}>
                {user?.id === selectedRequest.recipient_id &&
                  selectedRequest.status === "pending" && (
                    <div className={styles.responseButtons}>
                      <button
                        className={styles.approveButton}
                        onClick={() =>
                          handleResponse(selectedRequest.id, "approved")
                        }
                      >
                        승인
                      </button>
                      <button
                        className={styles.rejectButton}
                        onClick={() =>
                          handleResponse(selectedRequest.id, "rejected")
                        }
                      >
                        거절
                      </button>
                      <button
                        className={styles.holdButton}
                        onClick={() =>
                          handleResponse(selectedRequest.id, "on_hold")
                        }
                      >
                        보류
                      </button>
                    </div>
                  )}

                {/* 수신자가 승인한 요청을 완료 처리할 수 있는 버튼 */}
                {user?.id === selectedRequest.recipient_id &&
                  (selectedRequest.status === "approved" ||
                    selectedRequest.status === "on_hold") && (
                    <div className={styles.responseButtons}>
                      <button
                        className={styles.completeButton}
                        onClick={() =>
                          handleStatusUpdate(selectedRequest.id, "completed")
                        }
                      >
                        완료 처리
                      </button>
                      <button
                        className={styles.holdButton}
                        onClick={() =>
                          handleStatusUpdate(selectedRequest.id, "on_hold")
                        }
                      >
                        보류
                      </button>
                      <button
                        className={styles.extendButton}
                        onClick={() =>
                          handleStatusUpdate(selectedRequest.id, "extended")
                        }
                      >
                        연장
                      </button>
                    </div>
                  )}

                {user?.id === selectedRequest.requester_id &&
                  (selectedRequest.status === "approved" ||
                    selectedRequest.status === "on_hold") && (
                    <div className={styles.responseButtons}>
                      <button
                        className={styles.completeButton}
                        onClick={() =>
                          handleStatusUpdate(selectedRequest.id, "completed")
                        }
                      >
                        완료
                      </button>
                      <button
                        className={styles.holdButton}
                        onClick={() =>
                          handleStatusUpdate(selectedRequest.id, "on_hold")
                        }
                      >
                        보류
                      </button>
                      <button
                        className={styles.extendButton}
                        onClick={() =>
                          handleStatusUpdate(selectedRequest.id, "extended")
                        }
                      >
                        연장
                      </button>
                    </div>
                  )}
              </div>
            </div>
          </div>
        )}

        {/* 생성 모달 */}
        {showCreateModal && (
          <div
            className={styles.modalOverlay}
            onClick={() => setShowCreateModal(false)}
          >
            <div
              className={styles.modalContent}
              onClick={(e) => e.stopPropagation()}
            >
              <div className={styles.modalHeader}>
                <h2>새 업무협조요청</h2>
                <button
                  className={styles.closeButton}
                  onClick={() => setShowCreateModal(false)}
                >
                  ×
                </button>
              </div>

              <div className={styles.modalBody}>
                <form
                  className={styles.createForm}
                  onSubmit={handleSubmitRequest}
                >
                  <div className={styles.formGroup}>
                    <label>제목</label>
                    <input
                      type="text"
                      name="title"
                      value={formData.title}
                      onChange={handleFormChange}
                      placeholder="요청 제목을 입력하세요"
                      required
                    />
                  </div>

                  <div className={styles.formGroup}>
                    <label>수신자</label>
                    <select
                      name="recipient_id"
                      value={formData.recipient_id}
                      onChange={handleFormChange}
                      required
                    >
                      <option value="">수신자를 선택하세요</option>
                      {users.map((user) => (
                        <option key={user.id} value={user.id}>
                          {user.name} ({user.email})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className={styles.formGroup}>
                    <label>시작일</label>
                    <input
                      type="datetime-local"
                      name="deadline_start"
                      value={formData.deadline_start}
                      onChange={handleFormChange}
                      required
                    />
                  </div>

                  <div className={styles.formGroup}>
                    <label>마감일</label>
                    <input
                      type="datetime-local"
                      name="deadline_end"
                      value={formData.deadline_end}
                      onChange={handleFormChange}
                      required
                    />
                  </div>

                  <div className={styles.formGroup}>
                    <label>요청 내용</label>
                    <textarea
                      name="description"
                      value={formData.description}
                      onChange={handleFormChange}
                      rows={6}
                      placeholder="요청 내용을 상세히 입력하세요"
                      required
                    />
                  </div>
                </form>
              </div>

              <div className={styles.modalFooter}>
                <button
                  type="button"
                  className={styles.cancelButton}
                  onClick={() => setShowCreateModal(false)}
                >
                  취소
                </button>
                <button
                  type="submit"
                  className={styles.submitButton}
                  onClick={handleSubmitRequest}
                >
                  요청 보내기
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
