"use client";

import { useAuth } from "@/components/AuthContext";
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

export default function AttendancePage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [attendanceData, setAttendanceData] =
    useState<TodayAttendanceData | null>(null);
  const [schedule1, setSchedule1] = useState<UserEducationSchedule[]>([]);
  const [schedule2, setSchedule2] = useState<UserEducationSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentTime, setCurrentTime] = useState(new Date());

  // 인증 확인
  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      router.push("/auth/login");
    }
  }, [user, isLoading, router]);

  // 실시간 시계 업데이트
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // 데이터 로드
  useEffect(() => {
    if (!user) return;

    const loadData = async () => {
      try {
        setLoading(true);

        // 출석 데이터 로드
        const attendanceInfo = await getTodayAttendance(user.id);
        setAttendanceData(attendanceInfo);

        // 개인별 교육 일정 로드
        const schedules = await getUserEducationSchedules(user.id);
        setSchedule1(schedules.session1);
        setSchedule2(schedules.session2);
      } catch (error) {
        console.error("데이터 로드 오류:", error);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [user]);

  // 출석 처리
  const handleAttendance = async () => {
    if (!user || !attendanceData) return;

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
      console.error("출석 처리 오류:", error);
      alert("출석 처리 중 오류가 발생했습니다.");
    }
  };

  // 퇴실 처리
  const handleExit = async () => {
    if (!user || !attendanceData) return;

    // 퇴실시간을 현재 시간으로 미리 설정
    const exitTimeString = new Date().toLocaleTimeString("ko-KR", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });

    // 즉시 UI 업데이트 (퇴실시간 즉시 반영)
    setAttendanceData((prev) => {
      if (!prev) return null;
      console.log("퇴실 처리 - 즉시 UI 업데이트:", exitTimeString);
      return {
        ...prev,
        currentStatus: "exit" as const,
        exitTime: exitTimeString,
      };
    });

    try {
      const result = await checkOut(user.id);

      if (result.success) {
        // 퇴실시간을 확실히 설정
        setAttendanceData((prev) => {
          if (!prev) return null;
          console.log("퇴실 성공 - 최종 설정:", exitTimeString);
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
      console.error("퇴실 처리 오류:", error);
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
    }
  };

  // 진행률 계산
  const getProgressPercentage = () => {
    if (!attendanceData) return 0;
    return (
      (attendanceData.totalWorkHours / attendanceData.targetWorkHours) * 100
    );
  };

  // 시간 표시 포맷
  const formatHours = (hours: number) => {
    const h = Math.floor(hours);
    const m = Math.floor((hours - h) * 60);
    return `${h}h ${m}m`;
  };

  // TIME 형식을 HH:MM으로 변환
  const formatTimeDisplay = (timeString?: string) => {
    if (!timeString) return "";
    // TIME 형식 (HH:MM:SS)에서 HH:MM만 추출
    return timeString.substring(0, 5);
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

  // 상태 한글 변환
  const getStatusText = (status: "absent" | "present" | "exit") => {
    switch (status) {
      case "absent":
        return "결석";
      case "present":
        return "출석";
      case "exit":
        return "퇴실";
      default:
        return "결석";
    }
  };

  // 교육 일정 테이블 렌더링 함수
  const renderScheduleTable = (
    schedules: UserEducationSchedule[],
    title: string
  ) => {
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
              const item = schedules.find((s) => s.session_number === num);
              return (
                <div
                  key={num}
                  className={`${styles.scheduleCell} ${
                    item?.morning_check_in ? styles.hasTime : ""
                  }`}
                >
                  {formatTimeDisplay(item?.morning_check_in)}
                </div>
              );
            })}

            {/* 오전 퇴실 */}
            <div className={styles.scheduleHeaderCell}>오전 퇴실</div>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((num) => {
              const item = schedules.find((s) => s.session_number === num);
              return (
                <div
                  key={num}
                  className={`${styles.scheduleCell} ${
                    item?.morning_check_out ? styles.hasTime : ""
                  }`}
                >
                  {formatTimeDisplay(item?.morning_check_out)}
                </div>
              );
            })}

            {/* 오후 출석 */}
            <div className={styles.scheduleHeaderCell}>오후 출석</div>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((num) => {
              const item = schedules.find((s) => s.session_number === num);
              return (
                <div
                  key={num}
                  className={`${styles.scheduleCell} ${
                    item?.afternoon_check_in ? styles.hasTime : ""
                  }`}
                >
                  {formatTimeDisplay(item?.afternoon_check_in)}
                </div>
              );
            })}

            {/* 오후 퇴실 */}
            <div className={styles.scheduleHeaderCell}>오후 퇴실</div>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((num) => {
              const item = schedules.find((s) => s.session_number === num);
              return (
                <div
                  key={num}
                  className={`${styles.scheduleCell} ${
                    item?.afternoon_check_out ? styles.hasTime : ""
                  }`}
                >
                  {formatTimeDisplay(item?.afternoon_check_out)}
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
              const item = schedules.find((s) => s.session_number === num);
              return (
                <div
                  key={num}
                  className={`${styles.scheduleCell} ${
                    item?.morning_check_in ? styles.hasTime : ""
                  }`}
                >
                  {formatTimeDisplay(item?.morning_check_in)}
                </div>
              );
            })}

            {/* 오전 퇴실 */}
            <div className={styles.scheduleHeaderCell}>오전 퇴실</div>
            {Array.from({ length: 10 }, (_, i) => i + 11).map((num) => {
              const item = schedules.find((s) => s.session_number === num);
              return (
                <div
                  key={num}
                  className={`${styles.scheduleCell} ${
                    item?.morning_check_out ? styles.hasTime : ""
                  }`}
                >
                  {formatTimeDisplay(item?.morning_check_out)}
                </div>
              );
            })}

            {/* 오후 출석 */}
            <div className={styles.scheduleHeaderCell}>오후 출석</div>
            {Array.from({ length: 10 }, (_, i) => i + 11).map((num) => {
              const item = schedules.find((s) => s.session_number === num);
              return (
                <div
                  key={num}
                  className={`${styles.scheduleCell} ${
                    item?.afternoon_check_in ? styles.hasTime : ""
                  }`}
                >
                  {formatTimeDisplay(item?.afternoon_check_in)}
                </div>
              );
            })}

            {/* 오후 퇴실 */}
            <div className={styles.scheduleHeaderCell}>오후 퇴실</div>
            {Array.from({ length: 10 }, (_, i) => i + 11).map((num) => {
              const item = schedules.find((s) => s.session_number === num);
              return (
                <div
                  key={num}
                  className={`${styles.scheduleCell} ${
                    item?.afternoon_check_out ? styles.hasTime : ""
                  }`}
                >
                  {formatTimeDisplay(item?.afternoon_check_out)}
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
    <div className="min-h-screen bg-gray-50">
      <Header />

      <div className="max-w-7xl mx-auto px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* 왼쪽 패널: 출석 관리 */}
          <div className="space-y-6">
            {/* 교육생 정보 */}
            <div className={styles.studentInfoCard}>
              <h3 className={styles.cardTitle}>교육생 정보</h3>
              <div className={styles.studentDetails}>
                <div className={styles.studentItem}>
                  {attendanceData.user.branch}
                </div>
                <div className={styles.studentItem}>
                  {attendanceData.user.team}
                </div>
                <div className={styles.studentItem}>
                  {attendanceData.user.name} (교육생)
                </div>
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
                <div className={styles.totalHoursText}>
                  {formatHours(attendanceData.totalWorkHours)}
                </div>
                <div className={styles.statusSection}>
                  <div className={styles.statusLabel}>
                    상태 : {getStatusText(attendanceData.currentStatus)}
                  </div>
                  <div className={styles.statusHint}>
                    &lt;결석, 출석, 퇴실&gt;
                  </div>
                </div>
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
                  <span className={styles.progressEnd}>
                    {attendanceData.targetWorkHours}h (목표)
                  </span>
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
                  disabled={false}
                >
                  출석
                </button>
                <button
                  className={styles.exitButton}
                  onClick={handleExit}
                  disabled={false}
                >
                  {attendanceData.currentStatus === "exit"
                    ? "퇴실완료"
                    : "퇴실"}
                </button>
              </div>
            </div>
          </div>

          {/* 오른쪽 패널: 교육 일정 */}
          <div className="space-y-6">
            {/* 1회차 교육 */}
            {renderScheduleTable(schedule1, "1회차 교육")}

            {/* 2회차 교육 */}
            {renderScheduleTable(schedule2, "2회차 교육")}
          </div>
        </div>
      </div>
    </div>
  );
}
