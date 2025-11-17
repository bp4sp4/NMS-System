"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Header from "@/components/Navigation";
import styles from "./page.module.css";
import {
  getTodayAttendance,
  checkIn,
  checkOut,
  getUserEducationSchedules,
  TodayAttendanceData,
  UserEducationSchedule,
} from "@/lib/attendance";
import { ThemeWrapper } from "@/components/ThemeWrapper";
import { useMaintenanceCheck } from "@/utils/maintenanceCheck";

export default function AttendancePage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const { MaintenanceGuard } = useMaintenanceCheck();
  const [attendanceData, setAttendanceData] =
    useState<TodayAttendanceData | null>(null);
  const [schedule1, setSchedule1] = useState<UserEducationSchedule[]>([]);
  const [schedule2, setSchedule2] = useState<UserEducationSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastCheckedDate, setLastCheckedDate] = useState<string>("");

  // 인증 확인
  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      router.push("/auth/login");
    }
  }, [user, isLoading, router]);

  // 날짜 변경 감지 및 초기화
  const checkAndResetForNewDay = () => {
    const today = new Date().toISOString().split("T")[0];

    // 마지막으로 확인한 날짜가 있고, 오늘 날짜와 다르면 초기화
    if (lastCheckedDate && lastCheckedDate !== today) {
      logger.log("새로운 날짜 감지 - 데이터 초기화:", {
        lastCheckedDate,
        today,
      });

      // 출석 데이터 초기화
      setAttendanceData(null);
      setSchedule1([]);
      setSchedule2([]);

      // 페이지 새로고침하여 새로운 날짜의 데이터 로드
      window.location.reload();
    }

    // 현재 날짜를 마지막 확인 날짜로 설정
    setLastCheckedDate(today);
  };

  // 실시간 시계 업데이트 및 교육 일정 데이터 새로고침
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(new Date());

      // 매 분마다 날짜 체크 (새로운 날이 되었는지 확인)
      checkAndResetForNewDay();

      // 5분마다 교육 일정 데이터 새로고침 (어드민에서 수정된 내용 반영)
      if (
        user &&
        currentTime.getMinutes() % 5 === 0 &&
        currentTime.getSeconds() < 5
      ) {
        const refreshData = async () => {
          try {
            const schedules = await getUserEducationSchedules(user.id);
            setSchedule1(schedules.session1);
            setSchedule2(schedules.session2);

            // 교육 일정에서 오늘의 출석 시간이 있으면 출석 데이터 업데이트
            const today = new Date().toISOString().split("T")[0];
            const todaySchedule = [
              ...schedules.session1,
              ...schedules.session2,
            ].find(
              (schedule) => schedule.date === today && schedule.morning_check_in
            );

            if (
              todaySchedule &&
              todaySchedule.morning_check_in &&
              attendanceData
            ) {
              const [hours, minutes] =
                todaySchedule.morning_check_in.split(":");
              const formattedTime = `${hours}:${minutes}`;

              setAttendanceData((prev) =>
                prev
                  ? {
                      ...prev,
                      attendanceTime: formattedTime,
                      currentStatus: prev.exitTime ? "exit" : "present",
                    }
                  : prev
              );
            }
          } catch (error) {
            logger.error("교육 일정 데이터 새로고침 오류:", error);
          }
        };
        refreshData();
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [user, attendanceData, currentTime]);

  // 데이터 로드
  useEffect(() => {
    if (!user) return;

    // 페이지 로드 시 날짜 체크 및 초기화
    checkAndResetForNewDay();

    const loadData = async () => {
      try {
        setLoading(true);

        // 출석 데이터 로드
        const attendanceInfo = await getTodayAttendance(user.id);

        // 개인별 교육 일정 로드
        const schedules = await getUserEducationSchedules(user.id);
        setSchedule1(schedules.session1);
        setSchedule2(schedules.session2);

        // 교육 일정에서 오늘의 출석 시간이 있으면 출석 데이터 업데이트
        const today = new Date().toISOString().split("T")[0];
        const todaySchedule = [
          ...schedules.session1,
          ...schedules.session2,
        ].find(
          (schedule) => schedule.date === today && schedule.morning_check_in
        );

        if (todaySchedule && todaySchedule.morning_check_in && attendanceInfo) {
          // 교육 일정의 출석 시간으로 업데이트
          const [hours, minutes] = todaySchedule.morning_check_in.split(":");
          const formattedTime = `${hours}:${minutes}`;

          setAttendanceData({
            ...attendanceInfo,
            attendanceTime: formattedTime,
            currentStatus: attendanceInfo.exitTime ? "exit" : "present",
          });
        } else {
          setAttendanceData(attendanceInfo);
        }
      } catch (error) {
        logger.error("데이터 로드 오류:", error);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [user]);

  // 출석 처리
  const handleAttendance = async () => {
    if (!user || !attendanceData || isProcessing) return;

    setIsProcessing(true);
    try {
      const result = await checkIn(user.id);

      if (result.success) {
        // 데이터 새로고침
        const updatedData = await getTodayAttendance(user.id);
        setAttendanceData(updatedData);

        // 교육 일정도 새로고침
        const schedules = await getUserEducationSchedules(user.id);
        setSchedule1(schedules.session1);
        setSchedule2(schedules.session2);

        alert(result.message);
      } else {
        alert(result.message);
        // 인증 오류가 있어도 계속 진행 (RLS 비활성화로 해결됨)
      }
    } catch (error) {
      logger.error("출석 처리 오류:", error);
      alert("출석 처리 중 오류가 발생했습니다.");
    } finally {
      setIsProcessing(false);
    }
  };

  // 퇴실 처리
  const handleExit = async () => {
    if (!user || !attendanceData || isProcessing) return;

    // 퇴실시간을 현재 시간으로 미리 설정
    const exitTimeString = new Date().toLocaleTimeString("ko-KR", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });

    // 즉시 UI 업데이트 (퇴실시간 즉시 반영)
    setAttendanceData((prev) => {
      if (!prev) return null;
      logger.log("퇴실 처리 - 즉시 UI 업데이트:", exitTimeString);
      return {
        ...prev,
        currentStatus: "exit" as const,
        exitTime: exitTimeString,
      };
    });

    setIsProcessing(true);
    try {
      const result = await checkOut(user.id);

      if (result.success) {
        // 퇴실시간을 확실히 설정
        setAttendanceData((prev) => {
          if (!prev) return null;
          logger.log("퇴실 성공 - 최종 설정:", exitTimeString);
          return {
            ...prev,
            currentStatus: "exit" as const,
            exitTime: exitTimeString,
            totalWorkHours: prev.totalWorkHours + (result.workHours || 0),
          };
        });

        // 교육 일정도 새로고침
        const schedules = await getUserEducationSchedules(user.id);
        setSchedule1(schedules.session1);
        setSchedule2(schedules.session2);

        alert(result.message);
      } else {
        alert(result.message);
        // 인증 오류가 있어도 계속 진행 (RLS 비활성화로 해결됨)
        // 실패시 상태 되돌리기
        setAttendanceData((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            currentStatus: "present" as const,
            exitTime: undefined,
          };
        });
      }
    } catch (error) {
      logger.error("퇴실 처리 오류:", error);
      alert("퇴실 처리 중 오류가 발생했습니다.");
      // 실패시 상태 되돌리기
      setAttendanceData((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          currentStatus: "present" as const,
          exitTime: undefined,
        };
      });
    } finally {
      setIsProcessing(false);
    }
  };

  // 진행률 계산 (일별 기준, 매일 초기화)
  const getProgressPercentage = () => {
    if (!attendanceData) return 0;

    if (
      attendanceData.currentStatus === "present" &&
      attendanceData.attendanceTime
    ) {
      const now = new Date();
      const attendanceTime = new Date();

      // 출석 시간 파싱 (HH:MM 형식)
      const [hours, minutes] = attendanceData.attendanceTime
        .split(":")
        .map(Number);
      attendanceTime.setHours(hours, minutes, 0, 0);

      // 경과 시간 계산 (시간 단위)
      const elapsedMs = now.getTime() - attendanceTime.getTime();
      const elapsedHours = elapsedMs / (1000 * 60 * 60); // 밀리초를 시간으로 변환

      // 오늘 경과 시간만 계산 (매일 0시간부터 시작)
      const todayElapsedHours = Math.max(0, elapsedHours);

      // 7시간을 초과하지 않도록 제한
      const finalHours = Math.min(todayElapsedHours, 7);

      return (finalHours / 7) * 100;
    }

    // 퇴실 완료된 경우 오늘 근무시간 기준으로 계산
    if (
      attendanceData.currentStatus === "exit" &&
      attendanceData.todayRecord?.work_hours
    ) {
      const todayWorkHours = attendanceData.todayRecord.work_hours;
      return Math.min((todayWorkHours / 7) * 100, 100);
    }

    // 기본값: 0%
    return 0;
  };

  // 시간 표시 포맷 (일별 기준, 매일 초기화)
  const formatHours = () => {
    // 현재 시간이 출석 시간 이후이고 퇴실하지 않은 경우 실시간 계산
    if (
      attendanceData?.currentStatus === "present" &&
      attendanceData?.attendanceTime
    ) {
      const now = new Date();
      const attendanceTime = new Date();

      // 출석 시간 파싱 (HH:MM 형식)
      const [hours, minutes] = attendanceData.attendanceTime
        .split(":")
        .map(Number);
      attendanceTime.setHours(hours, minutes, 0, 0);

      // 경과 시간 계산 (시간 단위)
      const elapsedMs = now.getTime() - attendanceTime.getTime();
      const elapsedHours = elapsedMs / (1000 * 60 * 60);

      // 오늘 경과 시간만 표시 (매일 0시간부터 시작)
      const todayElapsedHours = Math.max(0, elapsedHours);

      const h = Math.floor(todayElapsedHours);
      const m = Math.floor((todayElapsedHours - h) * 60);
      return `${h}h ${m}m`;
    }

    // 퇴실 완료된 경우 오늘 근무시간 표시
    if (
      attendanceData?.currentStatus === "exit" &&
      attendanceData?.todayRecord?.work_hours
    ) {
      const todayWorkHours = attendanceData.todayRecord.work_hours;
      const h = Math.floor(todayWorkHours);
      const m = Math.floor((todayWorkHours - h) * 60);
      return `${h}h ${m}m`;
    }

    // 기본값: 0h 0m
    return "0h 0m";
  };

  // 시간 데이터가 있으면 날짜 표시 (MM/DD 형식 또는 지각 표시)
  const formatTimeDisplay = (
    timeString?: string,
    isLate?: boolean,
    dateString?: string
  ) => {
    if (!timeString) return "";

    // dateString이 있으면 그 날짜를 사용, 없으면 오늘 날짜
    const targetDate = dateString ? new Date(dateString) : new Date();
    const month = String(targetDate.getMonth() + 1).padStart(2, "0");
    const day = String(targetDate.getDate()).padStart(2, "0");

    // 지각인 경우 줄바꿈으로 분리
    if (isLate) {
      return (
        <>
          {month}/{day}
          <br />
          지각
        </>
      );
    }

    return `${month}/${day}`;
  };

  // 18시 이후 퇴실인지 확인하는 함수
  const isAfter6PMExit = (timeString?: string) => {
    if (!timeString) return false;
    const hour = parseInt(timeString.split(":")[0]);
    return hour >= 18; // 18시 이후
  };

  // 현재 날짜/시간 포맷
  const formatCurrentDate = () => {
    return currentTime.toLocaleDateString("ko-KR", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
    });
  };

  const formatCurrentTime = () => {
    return currentTime.toLocaleTimeString("ko-KR", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  };

  // 퇴실 버튼 활성화 여부 체크 (18시 이후)
  const isCheckOutAllowed = () => {
    const currentHour = currentTime.getHours();
    logger.log("현재 시간:", currentHour, "18시 이후 여부:", currentHour >= 18);
    return currentHour >= 18;
  };

  // 교육 완료 여부 체크
  const isEducationCompleted = () => {
    const session1Count = schedule1.length;
    const session2Count = schedule2.length;
    return session1Count >= 20 && session2Count >= 20;
  };

  // 교육 일정 테이블 렌더링 함수 (간소화: 오전 출석, 오후 퇴실만)
  const renderScheduleTable = (
    schedules: UserEducationSchedule[],
    title: string
  ) => {
    // 데이터가 없어도 기본 테이블 구조 표시
    const hasData = schedules && schedules.length > 0;

    return (
      <div className={styles.scheduleCard}>
        <h3 className={styles.scheduleTitle}>{title}</h3>

        {/* 1-10회차 */}
        <div className={styles.sessionGroup}>
          <div className={styles.sessionGroupTitle}>1-10회차</div>
          <div className={styles.scheduleTableCompact}>
            {/* 헤더 */}
            <div className={styles.scheduleHeaderCell}>회차</div>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((num) => (
              <div key={num} className={styles.scheduleHeaderCell}>
                {num}
              </div>
            ))}

            {/* 오전 출석 */}
            <div className={styles.scheduleHeaderCell}>오전 출석</div>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((num) => {
              const item = hasData
                ? schedules.find((s) => s.session_number === num)
                : null;
              const hasMorningCheckIn = item?.morning_check_in;
              return (
                <div
                  key={num}
                  className={`${styles.scheduleCell} ${
                    hasMorningCheckIn ? styles.hasTime : ""
                  } ${item?.is_late ? styles.lateIndicator : ""}`}
                >
                  {hasMorningCheckIn
                    ? formatTimeDisplay(
                        item.morning_check_in,
                        item.is_late,
                        item.date
                      )
                    : ""}
                </div>
              );
            })}

            {/* 오후 퇴실 */}
            <div className={styles.scheduleHeaderCell}>오후 퇴실</div>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((num) => {
              const item = hasData
                ? schedules.find((s) => s.session_number === num)
                : null;
              const hasAfternoonData = item?.afternoon_check_in || item?.afternoon_check_out;
              const isAfter6PM = isAfter6PMExit(item?.afternoon_check_out);
              return (
                <div
                  key={num}
                  className={`${styles.scheduleCell} ${
                    hasAfternoonData ? styles.hasTime : ""
                  } ${isAfter6PM ? styles.exitTimeIndicator : ""}`}
                >
                  {item?.afternoon_check_in
                    ? formatTimeDisplay(
                        item.afternoon_check_in,
                        false,
                        item.date
                      )
                    : item?.afternoon_check_out
                    ? formatTimeDisplay(
                        item.afternoon_check_out,
                        false,
                        item.date
                      )
                    : ""}
                </div>
              );
            })}
          </div>
        </div>

        {/* 11-20회차 */}
        <div className={styles.sessionGroup}>
          <div className={styles.sessionGroupTitle}>11-20회차</div>
          <div className={styles.scheduleTableCompact}>
            {/* 헤더 */}
            <div className={styles.scheduleHeaderCell}>회차</div>
            {Array.from({ length: 10 }, (_, i) => i + 11).map((num) => (
              <div key={num} className={styles.scheduleHeaderCell}>
                {num}
              </div>
            ))}

            {/* 오전 출석 */}
            <div className={styles.scheduleHeaderCell}>오전 출석</div>
            {Array.from({ length: 10 }, (_, i) => i + 11).map((num) => {
              const item = hasData
                ? schedules.find((s) => s.session_number === num)
                : null;
              const hasMorningCheckIn = item?.morning_check_in;
              return (
                <div
                  key={num}
                  className={`${styles.scheduleCell} ${
                    hasMorningCheckIn ? styles.hasTime : ""
                  } ${item?.is_late ? styles.lateIndicator : ""}`}
                >
                  {hasMorningCheckIn
                    ? formatTimeDisplay(
                        item.morning_check_in,
                        item.is_late,
                        item.date
                      )
                    : ""}
                </div>
              );
            })}

            {/* 오후 퇴실 */}
            <div className={styles.scheduleHeaderCell}>오후 퇴실</div>
            {Array.from({ length: 10 }, (_, i) => i + 11).map((num) => {
              const item = hasData
                ? schedules.find((s) => s.session_number === num)
                : null;
              const hasAfternoonData = item?.afternoon_check_in || item?.afternoon_check_out;
              const isAfter6PM = isAfter6PMExit(item?.afternoon_check_out);
              return (
                <div
                  key={num}
                  className={`${styles.scheduleCell} ${
                    hasAfternoonData ? styles.hasTime : ""
                  } ${isAfter6PM ? styles.exitTimeIndicator : ""}`}
                >
                  {item?.afternoon_check_in
                    ? formatTimeDisplay(
                        item.afternoon_check_in,
                        false,
                        item.date
                      )
                    : item?.afternoon_check_out
                    ? formatTimeDisplay(
                        item.afternoon_check_out,
                        false,
                        item.date
                      )
                    : ""}
                </div>
              );
            })}
          </div>
        </div>
      </div>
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

  if (!user || !attendanceData) {
    return null;
  }

  return (
    <MaintenanceGuard>
    <ThemeWrapper>
      <div className="min-h-screen bg-gray-50">
        <Header />

        <div className="max-w-7xl mx-auto px-6 py-8">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* 왼쪽 패널: 교육생 정보 & 출석 관리 */}
          <div className="lg:col-span-1 space-y-4">
            {/* 교육생 정보 - 가로 한 줄 배치 */}
            <div className={styles.studentInfoCard}>
              <h3 className={styles.cardTitle}>교육생 정보</h3>
              <div className={styles.studentInfoHorizontal}>
                <span className={styles.studentInfoItem}>
                  {attendanceData.user.branch}
                </span>
                <span className={styles.studentInfoSeparator}>|</span>
                <span className={styles.studentInfoItem}>
                  {attendanceData.user.team}
                </span>
                <span className={styles.studentInfoSeparator}>|</span>
                <span className={styles.studentInfoItem}>
                  {attendanceData.user.name} (교육생)
                </span>
              </div>
            </div>

            {/* 출석 관리 */}
            <div className={styles.attendanceCard}>
              <h3 className={styles.cardTitle}>출석 관리</h3>

              {/* 현재 날짜와 시간 */}
              <div className={styles.datetimeSection}>
                <div className={styles.dateText}>{formatCurrentDate()}</div>
                <div className={styles.timeText}>{formatCurrentTime()}</div>
              </div>

              {/* 출석 시간 표시 */}
              <div className={styles.attendanceTimeSection}>
                <div className={styles.totalHoursText}>{formatHours()}</div>
              </div>

              {/* 진행률 바 */}
              <div className={styles.progressSection}>
                <div className={styles.progressBar}>
                  <div
                    className={styles.progressFill}
                    style={{ width: `${getProgressPercentage()}%` }}
                  ></div>
                </div>
                <div className={styles.progressLabels}>
                  <span className={styles.progressStart}>0h</span>
                  <span className={styles.progressEnd}>7h (목표)</span>
                </div>
              </div>

              {/* 출석/퇴실 시간 */}
              <div className={styles.timeFieldsSection}>
                <div className={styles.timeField}>
                  <label className={styles.timeFieldLabel}>출석시간</label>
                  <div className={styles.timeFieldValue}>
                    {attendanceData.attendanceTime || "미등록"}
                  </div>
                </div>
                <div className={styles.timeField}>
                  <label className={styles.timeFieldLabel}>퇴실시간</label>
                  <div
                    className={`${styles.timeFieldValue} ${styles.exitTimeField}`}
                  >
                    {(() => {
                      if (attendanceData.currentStatus === "exit") {
                        return attendanceData.exitTime || "15:40";
                      }
                      return "미등록";
                    })()}
                  </div>
                </div>
              </div>

              {/* 버튼 */}
              <div className={styles.buttonSection}>
                <button
                  className={styles.attendButton}
                  onClick={handleAttendance}
                  disabled={
                    isProcessing ||
                    attendanceData.currentStatus === "present" ||
                    attendanceData.currentStatus === "exit" ||
                    isEducationCompleted()
                  }
                >
                  {isProcessing
                    ? "처리중..."
                    : isEducationCompleted()
                    ? "교육완료"
                    : attendanceData.currentStatus === "present"
                    ? "출석완료"
                    : attendanceData.currentStatus === "exit"
                    ? "퇴실완료"
                    : "출석"}
                </button>
                <button
                  className={`${styles.exitButton} ${
                    attendanceData.currentStatus === "exit" ||
                    (isCheckOutAllowed() &&
                      attendanceData.currentStatus === "present")
                      ? styles.completed
                      : ""
                  }`}
                  onClick={handleExit}
                  disabled={
                    attendanceData.currentStatus === "exit" ||
                    !isCheckOutAllowed() ||
                    isProcessing
                  }
                >
                  {(() => {
                    logger.log("퇴실 버튼 상태:", {
                      currentStatus: attendanceData.currentStatus,
                      isCheckOutAllowed: isCheckOutAllowed(),
                      isProcessing,
                    });
                    if (attendanceData.currentStatus === "exit") {
                      return "퇴실완료";
                    } else if (!isCheckOutAllowed()) {
                      return "18시 후 퇴실 가능";
                    } else if (isProcessing) {
                      return "처리중...";
                    } else {
                      return "퇴실";
                    }
                  })()}
                </button>
              </div>
            </div>
          </div>

          {/* 오른쪽 패널: 교육 일정 */}
          <div className="lg:col-span-2 space-y-6">
            {/* 오전 출석 테이블 */}
            {renderScheduleTable(schedule1, "1회차 교육")}

            {/* 오후 퇴실 테이블 */}
            {renderScheduleTable(schedule2, "2회차 교육")}
          </div>
          </div>
        </div>
      </div>
    </ThemeWrapper>
    </MaintenanceGuard>
  );
}
