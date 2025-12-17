"use client";

import React, { useState, useEffect } from "react";
import { logger } from "@/lib/logger";
import { getDeadlineAlerts, getRecipientRequests } from "@/lib/workCooperation";
import type { WorkCooperationRequest } from "@/lib/workCooperation";
import styles from "./DeadlineAlert.module.css";
import { supabase } from "@/lib/supabase";

interface DeadlineAlertProps {
  userId: string;
}

export default function DeadlineAlert({ userId }: DeadlineAlertProps) {
  const [alerts, setAlerts] = useState<WorkCooperationRequest[]>([]);
  const [showAlerts, setShowAlerts] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermission>("default");
  const [notifiedRequests, setNotifiedRequests] = useState<Set<string>>(
    new Set()
  );
  const [lastRequestCount, setLastRequestCount] = useState<number>(0);
  const [knownRequestIds, setKnownRequestIds] = useState<Set<string>>(
    new Set()
  );
  const [notifiedNewRequests, setNotifiedNewRequests] = useState<Set<string>>(
    new Set()
  );
  const [lastDeadlineNotification, setLastDeadlineNotification] = useState<{
    [key: string]: number; // requestId -> timestamp
  }>({});
  const [hasShownInitialNotifications, setHasShownInitialNotifications] =
    useState<boolean>(false);

  // 실시간: 본인에게 도착한 새 업무협조요청을 즉시 알림
  useEffect(() => {
    if (!userId) return;
    try {
      logger.log("[DeadlineAlert] Realtime 구독 시작", { userId });
      const channel = supabase
        .channel("work-coop-rt")
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "work_cooperation_requests",
            filter: `recipient_id=eq.${userId}`,
          },
          async (payload) => {
            const req: any = (payload as any).new;
            if (!req) return;
            logger.log("[DeadlineAlert] 새 요청 수신", {
              id: req.id,
              title: req.title,
              deadline_end: req.deadline_end,
            });
            if (typeof window !== 'undefined' && 'Notification' in window) {
              logger.log("[DeadlineAlert] 알림 권한 상태", Notification.permission);
            }
            showNewRequestNotification({
              id: req.id,
              title: req.title,
              deadline_end: req.deadline_end,
              requester_name: req.requester_name || "",
            } as any);
            logger.log("[DeadlineAlert] showNewRequestNotification 호출 완료", req.id);
          }
        )
        .subscribe();

      return () => {
        logger.log("[DeadlineAlert] Realtime 구독 해제", { userId });
        supabase.removeChannel(channel);
      };
    } catch (e) {
      logger.error("실시간 구독 설정 오류", e);
    }
  }, [userId]);

  // 로컬 스토리지에서 알림 기록 로드
  useEffect(() => {
    if (userId) {
      // 지나간 항목 관련 로컬 스토리지 강제 클리어
      const clearOverdueData = () => {
        const keys = [
          `notifiedNewRequests_${userId}`,
          `lastDeadlineNotification_${userId}`,
          `initialNotificationsShown_${userId}`
        ];
        keys.forEach(key => {
          localStorage.removeItem(key);
        });
        logger.log("지나간 항목 관련 로컬 스토리지 클리어 완료");
      };

      // 새 요청 알림 기록 로드
      const stored = localStorage.getItem(`notifiedNewRequests_${userId}`);
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          setNotifiedNewRequests(new Set(parsed));
          logger.log("저장된 새 요청 알림 기록 로드:", parsed.length, "개");
        } catch (error) {
          logger.error("새 요청 알림 기록 로드 오류:", error);
          clearOverdueData(); // 오류 시 클리어
        }
      }

      // 마감임박 알림 기록 로드
      const deadlineStored = localStorage.getItem(
        `lastDeadlineNotification_${userId}`
      );
      if (deadlineStored) {
        try {
          const parsed = JSON.parse(deadlineStored);
          setLastDeadlineNotification(parsed);
          logger.log(
            "저장된 마감임박 알림 기록 로드:",
            Object.keys(parsed).length,
            "개"
          );
        } catch (error) {
          logger.error("마감임박 알림 기록 로드 오류:", error);
          clearOverdueData(); // 오류 시 클리어
        }
      }

      // 로컬 스토리지 기반 초기 알림 표시 여부 확인 (하루 단위)
      const initialNotificationKey = `initialNotificationsShown_${userId}`;
      const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
      const hasShownInitial = localStorage.getItem(initialNotificationKey);
      logger.log(
        "초기 알림 체크 - 키:",
        initialNotificationKey,
        "값:",
        hasShownInitial
      );
      if (hasShownInitial === today) {
        setHasShownInitialNotifications(true);
        logger.log("이미 초기 알림을 표시했습니다. (오늘)");
      } else {
        // 날짜가 바뀌었으면 초기화
        localStorage.removeItem(initialNotificationKey);
        setHasShownInitialNotifications(false);
        logger.log("초기 알림을 아직 표시하지 않았거나 날짜가 변경되었습니다.");
      }
    }
  }, [userId]);

  // 알림 기록을 로컬 스토리지에 저장
  const saveNotifiedRequests = (newSet: Set<string>) => {
    if (userId) {
      const array = Array.from(newSet);
      localStorage.setItem(
        `notifiedNewRequests_${userId}`,
        JSON.stringify(array)
      );
      logger.log("새 요청 알림 기록 저장:", array.length, "개");
    }
  };

  // 마감임박 알림 기록을 로컬 스토리지에 저장
  const saveDeadlineNotification = (requestId: string, timestamp: number) => {
    if (userId) {
      const newRecord = { ...lastDeadlineNotification, [requestId]: timestamp };
      setLastDeadlineNotification(newRecord);
      localStorage.setItem(
        `lastDeadlineNotification_${userId}`,
        JSON.stringify(newRecord)
      );
      logger.log(
        "마감임박 알림 기록 저장:",
        requestId,
        new Date(timestamp).toLocaleString()
      );
    }
  };

  useEffect(() => {
    if (userId) {
      // 초기 권한 상태 설정
      if ("Notification" in window) {
        const currentPermission = Notification.permission;
        // 초기 설정 로그 제거 - 무한 로그 방지
        setNotificationPermission(currentPermission);
      }

      loadDeadlineAlerts();

      // 권한이 없으면 요청
      if ("Notification" in window && Notification.permission === "default") {
        requestNotificationPermission();
      }

      // 5분마다 알림 확인 (너무 자주 호출되지 않도록)
      const interval = setInterval(() => {
        loadDeadlineAlerts();
      }, 5 * 60 * 1000); // 5분

      return () => clearInterval(interval);
    }
  }, [userId]);

  // 알림 권한 요청
  const requestNotificationPermission = async () => {
    if ("Notification" in window) {
      logger.log("현재 알림 권한:", Notification.permission);
      const permission = await Notification.requestPermission();
      logger.log("알림 권한 요청 결과:", permission);
      setNotificationPermission(permission);

      // 권한이 허용되면 즉시 알림 테스트
      if (permission === "granted") {
        logger.log("알림 권한이 허용되었습니다. 테스트 알림을 표시합니다.");
        const testAlert = {
          id: "permission-test",
          title: "알림 권한 테스트",
          deadline_end: new Date(
            Date.now() + 24 * 60 * 60 * 1000
          ).toISOString(),
        } as WorkCooperationRequest;
        showBrowserNotification(testAlert, 1);
      }
    } else {
      logger.log("이 브라우저는 알림을 지원하지 않습니다.");
    }
  };

  const loadDeadlineAlerts = async () => {
    try {
      logger.log("loadDeadlineAlerts 시작 - userId:", userId);
      setLoading(true);

      // 새 요청 감지를 위해 수신자 요청만 가져오기
      const recipientRequestsResult = await getRecipientRequests(userId);
      logger.log("수신자 요청 조회 결과:", recipientRequestsResult);
      if (recipientRequestsResult.success && recipientRequestsResult.data) {
        logger.log("수신자 요청 수:", recipientRequestsResult.data.length);
        // 새 요청 감지
        checkForNewRequests(recipientRequestsResult.data);
      }

      // 데드라인 알림을 위해 3일 이내 요청 가져오기
      const result = await getDeadlineAlerts(userId, 3);
      logger.log("데드라인 알림 조회 결과:", result);
      if (result.success && result.data) {
        logger.log("데드라인 알림 요청 수:", result.data.length);
        setAlerts(result.data);
        checkAndShowNotifications(result.data);
      }
    } catch (error) {
      logger.error("데드라인 알림 로드 오류:", error);
    } finally {
      setLoading(false);
    }
  };

  // 새 요청 감지 함수
  const checkForNewRequests = (currentRequests: WorkCooperationRequest[]) => {
    logger.log(
      "checkForNewRequests 호출됨 - 요청 수:",
      currentRequests.length
    );
    logger.log("현재 알려진 요청 ID 수:", knownRequestIds.size);

    if (knownRequestIds.size === 0) {
      // 첫 로드 시에는 모든 요청을 알려진 요청으로 설정
      const currentIds = new Set(currentRequests.map((req) => req.id));
      setKnownRequestIds(currentIds);
      logger.log("첫 로드 - 알려진 요청 ID 설정 완료:", currentIds.size);

      // 로컬 스토리지에서 직접 확인 (상태 의존성 제거)
      const initialNotificationKey = `initialNotificationsShown_${userId}`;
      const hasShownInitial = localStorage.getItem(initialNotificationKey);
      logger.log("초기 알림 표시 체크 - 로컬스토리지 값:", hasShownInitial);

      if (!hasShownInitial) {
        localStorage.setItem(initialNotificationKey, "true");
        setHasShownInitialNotifications(true);
        logger.log("초기 알림 표시 설정 완료 - 키:", initialNotificationKey);

        // 로그인 시 수신자에게 온 모든 대기중인 요청 알림 표시 (이미 알림을 보낸 것은 제외)
        const pendingRequests = currentRequests.filter(
          (request) =>
            request.status === "pending" && !notifiedNewRequests.has(request.id)
        );
        logger.log("대기중인 요청 수:", pendingRequests.length);
        logger.log("이미 알림을 보낸 요청 수:", notifiedNewRequests.size);

        pendingRequests.forEach((request) => {
          logger.log("로그인 시 대기중인 요청 발견:", request.title);
          showNewRequestNotification(request);
          // 알림을 보낸 요청 ID 저장
          setNotifiedNewRequests((prev) => {
            const newSet = new Set(prev).add(request.id);
            saveNotifiedRequests(newSet);
            return newSet;
          });
        });
      } else {
        logger.log("이미 초기 알림을 표시했으므로 건너뜁니다.");
      }

      return;
    }

    // 새 요청 찾기 (수신자 요청 중에서, 이미 알림을 보낸 것은 제외)
    const newRequests = currentRequests.filter(
      (request) =>
        !knownRequestIds.has(request.id) &&
        request.status === "pending" &&
        !notifiedNewRequests.has(request.id)
    );

    // 새 요청이 있으면 알림 표시
    newRequests.forEach((request) => {
      logger.log("새 요청 감지:", request.title);
      showNewRequestNotification(request);
      // 알림을 보낸 요청 ID 저장
      setNotifiedNewRequests((prev) => {
        const newSet = new Set(prev).add(request.id);
        saveNotifiedRequests(newSet);
        return newSet;
      });
    });

    // 알려진 요청 ID 업데이트
    const currentIds = new Set(currentRequests.map((req) => req.id));
    setKnownRequestIds(currentIds);
  };

  // 브라우저 알림 표시
  const checkAndShowNotifications = (alerts: WorkCooperationRequest[]) => {
    // console.log 제거 - 무한 로그 방지

    // 실제 브라우저 권한 상태 확인
    const actualPermission =
      "Notification" in window ? Notification.permission : "denied";
    // 권한 체크 로그 제거 - 무한 로그 방지

    if (actualPermission !== "granted") {
      return;
    }

    alerts.forEach((alert) => {
      const daysLeft = getDaysUntilDeadline(alert.deadline_end);
      // 추가로 현재 날짜와 직접 비교하여 확실히 지나간 항목 제거
      const now = new Date();
      if (!alert.deadline_end) return; // deadline_end가 null이면 건너뛰기
      const deadline = new Date(alert.deadline_end);
      const isNotOverdue = deadline >= now;

      // 3일, 2일, 1일 남았을 때 각각 다른 알림 표시 (마감일이 지나지 않은 항목만)
      if (isNotOverdue && daysLeft >= 0 && daysLeft <= 3) {
        const currentTime = Date.now();
        const oneHour = 60 * 60 * 1000; // 1시간 (밀리초)
        const lastNotificationTime = lastDeadlineNotification[alert.id] || 0;

        // 1시간이 지났거나 처음 알림인 경우에만 표시
        if (currentTime - lastNotificationTime >= oneHour) {
          const notificationKey = `${alert.id}-${daysLeft}`;

          // 추가 중복 방지: 이미 알림을 보낸 요청인지 확인
          if (!notifiedRequests.has(notificationKey)) {
            logger.log(
              `${daysLeft}일 남은 요청 발견, 알림 표시:`,
              alert.title
            );
            showBrowserNotification(alert, daysLeft);
            // 즉시 상태 업데이트하여 중복 방지
            setLastDeadlineNotification((prev) => {
              const newRecord = { ...prev, [alert.id]: currentTime };
              localStorage.setItem(
                `lastDeadlineNotification_${userId}`,
                JSON.stringify(newRecord)
              );
              return newRecord;
            });
            // 알림을 보낸 요청 ID를 기록
            setNotifiedRequests((prev) => new Set(prev).add(notificationKey));
          } else {
            logger.log("이미 알림을 보낸 요청:", alert.title, `${daysLeft}일`);
          }
        } else {
          const remainingTime = Math.ceil(
            (oneHour - (currentTime - lastNotificationTime)) / (1000 * 60)
          );
          logger.log(
            `마감임박 알림 대기 중: ${alert.title} (${remainingTime}분 후 알림 가능)`
          );
        }
      }
    });
  };

  const showBrowserNotification = (
    alert: WorkCooperationRequest,
    daysLeft: number
  ) => {
    // 브라우저 알림 비활성화
    return;
    if ("Notification" in window && Notification.permission === "granted") {
      logger.log("브라우저 알림 생성 중:", alert.title, `${daysLeft}일 남음`);

      try {
        // 날짜별로 다른 메시지와 이모지 설정
        let title = "";
        let body = "";
        let emoji = "";

        if (daysLeft === 3) {
          emoji = "📅";
          title = "업무협조요청 데드라인 알림";
          body = `"${alert.title}" - 3일 남았습니다. 미리 준비해주세요!`;
        } else if (daysLeft === 2) {
          emoji = "⚠️";
          title = "업무협조요청 데드라인 임박";
          body = `"${alert.title}" - 2일 남았습니다. 빠른 처리 부탁드립니다!`;
        } else if (daysLeft === 1) {
          emoji = "🚨";
          title = "업무협조요청 데드라인 긴급";
          body = `"${alert.title}" - 1일 남았습니다. 오늘 중에 완료해주세요!`;
        } else if (daysLeft === 0) {
          emoji = "⏰";
          title = "업무협조요청 데드라인 마감";
          body = `"${alert.title}" - 오늘 마감입니다! 지금 바로 처리해주세요!`;
        }

        const notification = new Notification(title, {
          body: body,
          icon: "/favicon.ico",
          tag: `deadline-${alert.id}-${daysLeft}`, // 중복 방지 태그
          requireInteraction: true, // macOS에서 더 오래 표시
          silent: false,
          badge: "/favicon.ico", // macOS 배지 아이콘
        });

        notification.onclick = () => {
          logger.log("알림 클릭됨");
          window.focus();
          notification.close();
          // 알림 클릭 시 해당 요청 상세 페이지로 이동하거나 모달 열기
          setShowAlerts(true);
        };

        notification.onshow = () => {
          logger.log(
            `✅ 업무협조요청 알림이 표시되었습니다: ${alert.title} (${daysLeft}일 남음)`
          );
        };

        notification.onerror = (error) => {
          logger.error("❌ 업무협조요청 알림 오류:", error);
        };

        // 알림 지속 시간 설정 (긴급도에 따라) - macOS 호환성을 위해 더 길게
        const duration = daysLeft === 1 || daysLeft === 0 ? 20000 : 10000; // 1일 이하는 60초, 나머지는 45초
        setTimeout(() => {
          notification.close();
        }, duration);
      } catch (error) {
        logger.error("알림 생성 중 오류:", error);
      }
    } else {
      logger.log("알림을 표시할 수 없습니다. 권한:", Notification.permission);
    }
  };

  // 새 요청 알림 함수
  const showNewRequestNotification = (request: WorkCooperationRequest) => {
    // 브라우저 알림 비활성화
    return;
    if ("Notification" in window && Notification.permission === "granted") {
      try {
        let deadlineDate = "미정";
        if (request.deadline_end && request.deadline_end !== null) {
          deadlineDate = new Date(request.deadline_end as string).toLocaleDateString("ko-KR");
        } else if (request.deadline && request.deadline !== null) {
          deadlineDate = new Date(request.deadline as string).toLocaleDateString("ko-KR");
        }
        const requesterName = request.requester_name || "알 수 없는 사용자";
        const notification = new Notification("📨 새로운 업무협조요청", {
          body: `"${request.title}" - ${requesterName}님이 요청했습니다. (마감: ${deadlineDate})`,
          icon: "/favicon.ico",
          tag: `new-request-${request.id}`, // 고유 태그
          requireInteraction: true, // macOS 호환성
          silent: false,
          badge: "/favicon.ico", // macOS 배지 아이콘
        });

        notification.onclick = () => {
          window.focus();
          notification.close();
          // 알림 클릭 시 해당 요청 상세 페이지로 이동
          setShowAlerts(true);
        };

        notification.onshow = () => {
          logger.log("✅ 새 요청 알림이 표시되었습니다:", request.title);
        };

        notification.onerror = (error) => {
          logger.error("❌ 새 요청 알림 오류:", error);
        };

        // 45초 후 자동으로 닫기 (macOS 호환성)
        setTimeout(() => {
          notification.close();
        }, 45000);
      } catch (error) {
        logger.error("새 요청 알림 생성 중 오류:", error);
      }
    }
  };

  // 상태 변경 알림을 위한 함수 (외부에서 호출 가능)
  const showStatusChangeNotification = (
    title: string,
    status: string,
    action: string
  ) => {
    // 브라우저 알림 비활성화
    return;
    if ("Notification" in window && Notification.permission === "granted") {
      try {
        const statusEmojis: { [key: string]: string } = {
          approved: "✅",
          rejected: "❌",
          on_hold: "⏸️",
          completed: "🎉",
          extended: "⏰",
        };

        const emoji = statusEmojis[status] || "📋";
        const notification = new Notification("업무협조요청 상태 변경", {
          body: `${emoji} "${title}" ${action}`,
          icon: "/favicon.ico",
          tag: `status-${Date.now()}`, // 고유 태그
          requireInteraction: false,
          silent: false,
        });

        notification.onclick = () => {
          window.focus();
          notification.close();
        };

        // 30초 후 자동으로 닫기 (macOS 호환성)
        setTimeout(() => {
          notification.close();
        }, 30000);
      } catch (error) {
        logger.error("상태 변경 알림 생성 중 오류:", error);
      }
    }
  };

  // 전역 함수로 등록 (다른 컴포넌트에서 사용 가능)
  useEffect(() => {
    (window as any).showStatusChangeNotification = showStatusChangeNotification;
    (window as any).testNotification = () => {
      logger.log("수동 테스트 알림 호출됨");
      if ("Notification" in window && Notification.permission === "granted") {
        const notification = new Notification("🧪 수동 테스트 알림", {
          body: "알림 시스템이 정상적으로 작동합니다!",
          icon: "/favicon.ico",
          tag: "manual-test",
          requireInteraction: false,
          silent: false,
        });

        notification.onshow = () => {
          logger.log("✅ 수동 테스트 알림이 표시되었습니다!");
        };

        setTimeout(() => notification.close(), 5000);
      } else {
        logger.log("알림 권한이 없습니다:", Notification.permission);
      }
    };
  }, []);

  const getDaysUntilDeadline = (deadlineEnd: string | null) => {
    if (!deadlineEnd) return 999; // null이면 매우 큰 값 반환하여 필터링에서 제외
    const now = new Date();
    const deadline = new Date(deadlineEnd);
    const diffTime = deadline.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    // console.log 제거 - 무한 로그 방지
    return diffDays;
  };

  const getAlertType = (daysLeft: number) => {
    if (daysLeft <= 0) return "overdue";
    if (daysLeft <= 2) return "urgent";
    if (daysLeft <= 3) return "warning";
    return "normal";
  };

  const getAlertText = (daysLeft: number) => {
    if (daysLeft <= 0) return "마감됨";
    if (daysLeft === 1) return "1일 남음";
    return `${daysLeft}일 남음`;
  };

  const getAlertColor = (type: string) => {
    switch (type) {
      case "overdue":
        return "#dc3545";
      case "urgent":
        return "#dc3545";
      case "warning":
        return "#ffc107";
      default:
        return "#28a745";
    }
  };

  if (loading) {
    return null;
  }

  // 알림 권한이 없을 때 권한 요청 버튼 표시
  if (notificationPermission === "denied") {
    return (
      <div className={styles.alertContainer}>
        <button
          className={styles.permissionButton}
          onClick={requestNotificationPermission}
        >
          <span className={styles.alertIcon}>🔔</span>
          <span>알림 권한 허용</span>
        </button>
      </div>
    );
  }

  if (alerts.length === 0) {
    return null;
  }

  const urgentAlerts = alerts.filter((alert) => {
    if (!alert.deadline_end) return false; // deadline_end가 null이면 제외
    const daysLeft = getDaysUntilDeadline(alert.deadline_end);
    // 마감일이 지나지 않은 항목만 표시 (0일 이상, 3일 이하)
    // 추가로 현재 날짜와 직접 비교하여 확실히 지나간 항목 제거
    const now = new Date();
    const deadline = new Date(alert.deadline_end);
    const isNotOverdue = deadline >= now;
    
    // 디버깅을 위한 로그
    logger.log(`알림 필터링 - 제목: ${alert.title}, 마감일: ${alert.deadline_end}, 남은일수: ${daysLeft}, 지나지않음: ${isNotOverdue}`);
    
    const shouldShow = isNotOverdue && daysLeft >= 0 && daysLeft <= 3;
    if (!shouldShow) {
      logger.log(`제외된 항목: ${alert.title} (마감일: ${alert.deadline_end}, 남은일수: ${daysLeft})`);
    }
    
    return shouldShow;
  });

  // console.log 제거 - 무한 로그 방지

  // 긴급 알림이 없으면 표시하지 않음
  if (urgentAlerts.length === 0) {
    return null;
  }

  return (
    <div className={styles.alertContainer}>
      <button
        className={styles.alertButton}
        onClick={() => setShowAlerts(!showAlerts)}
      >
        <span className={styles.alertIcon}>⚠️</span>
        <span className={styles.alertText}>
          데드라인 임박 ({urgentAlerts.length}건)
        </span>
        <span className={styles.alertArrow}>{showAlerts ? "▲" : "▼"}</span>
      </button>

      {showAlerts && (
        <div className={styles.alertDropdown}>
          <div className={styles.alertHeader}>
            <h3>데드라인 임박 알림</h3>
            <button
              className={styles.closeButton}
              onClick={() => setShowAlerts(false)}
            >
              ×
            </button>
            {/* 디버깅용 강제 클리어 버튼 */}
            <button
              onClick={() => {
                if (userId) {
                  const keys = [
                    `notifiedNewRequests_${userId}`,
                    `lastDeadlineNotification_${userId}`,
                    `initialNotificationsShown_${userId}`
                  ];
                  keys.forEach(key => localStorage.removeItem(key));
                  alert('로컬 스토리지 클리어 완료! 페이지를 새로고침하세요.');
                  window.location.reload();
                }
              }}
              style={{
                background: 'red',
                color: 'white',
                border: 'none',
                padding: '5px 10px',
                borderRadius: '3px',
                fontSize: '12px',
                cursor: 'pointer',
                marginLeft: '10px'
              }}
            >
              캐시 클리어
            </button>
          </div>

          <div className={styles.alertList}>
            {urgentAlerts.map((alert) => {
              if (!alert.deadline_end) return null; // deadline_end가 null이면 렌더링하지 않음
              const daysLeft = getDaysUntilDeadline(alert.deadline_end);
              const alertType = getAlertType(daysLeft);
              const alertText = getAlertText(daysLeft);
              const alertColor = getAlertColor(alertType);

              return (
                <div key={alert.id} className={styles.alertItem}>
                  <div className={styles.alertItemHeader}>
                    <span
                      className={styles.alertBadge}
                      style={{ backgroundColor: alertColor }}
                    >
                      {alertText}
                    </span>
                    <span className={styles.alertTitle}>{alert.title}</span>
                  </div>

                  <div className={styles.alertItemInfo}>
                    <div className={styles.alertMeta}>
                      <span className={styles.alertLabel}>요청자:</span>
                      <span>{alert.requester_name || "알 수 없음"}</span>
                    </div>
                    <div className={styles.alertMeta}>
                      <span className={styles.alertLabel}>마감일:</span>
                      <span>
                        {new Date(alert.deadline_end).toLocaleDateString(
                          "ko-KR"
                        )}
                      </span>
                    </div>
                  </div>

                  <div className={styles.alertDescription}>
                    {alert.description.length > 100
                      ? `${alert.description.substring(0, 100)}...`
                      : alert.description}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
