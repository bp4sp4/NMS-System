"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import styles from "./page.module.css";

interface UserEducationSchedule {
  id: string;
  user_id: string;
  session_number: number;
  course_type: string;
  morning_check_in: string | null;
  morning_check_out: string | null;
  afternoon_check_in: string | null;
  afternoon_check_out: string | null;
  date: string;
  is_late: boolean;
  created_at: string;
  user: {
    name: string;
    email: string;
    branch: string;
    team: string;
  };
}

export default function AdminPracticalEducationPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [schedules, setSchedules] = useState<UserEducationSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSession, setSelectedSession] = useState<number | null>(null);
  const [editingSchedule, setEditingSchedule] =
    useState<UserEducationSchedule | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  // 당일을 기본으로 설정
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(
    today.getMonth() + 1
  ).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const [selectedDate, setSelectedDate] = useState<string | null>(todayStr);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // 권한 확인
  useEffect(() => {
    if (!isLoading && (!user || (!user.is_admin && !user.is_super_admin))) {
      router.push("/");
    }
  }, [user, isLoading, router]);

  // 데이터 로드
  const fetchSchedules = async () => {
    try {
      setLoading(true);

      const { data, error } = await supabase
        .from("user_education_schedules")
        .select(
          `
          *,
          user:users(name, email, branch, team)
        `
        )
        .order("date", { ascending: false })
        .order("session_number", { ascending: true });

      if (error) throw error;

      const formattedData = data?.map((item: any) => ({
        ...item,
        user: Array.isArray(item.user) ? item.user[0] : item.user,
      })) as UserEducationSchedule[];

      setSchedules(formattedData || []);
    } catch (error) {
      logger.error("데이터 로드 오류:", error);
      alert("데이터를 불러오는데 실패했습니다.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user && user.is_super_admin) {
      fetchSchedules();
    }
  }, [user]);

  // 필터링
  const filteredSchedules = schedules.filter((schedule) => {
    const sessionMatch =
      selectedSession === null || schedule.session_number === selectedSession;
    const searchMatch =
      searchTerm === "" ||
      schedule.user.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      schedule.user.branch.toLowerCase().includes(searchTerm.toLowerCase()) ||
      schedule.user.team.toLowerCase().includes(searchTerm.toLowerCase());

    return sessionMatch && searchMatch;
  });

  // 날짜별로 그룹화
  const groupedByDate = filteredSchedules.reduce((acc, schedule) => {
    const date = schedule.date;
    if (!acc[date]) {
      acc[date] = [];
    }
    acc[date].push(schedule);
    return acc;
  }, {} as Record<string, UserEducationSchedule[]>);

  // 달력 생성 함수
  const generateCalendar = () => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    const startDayOfWeek = firstDay.getDay();

    const calendar: (Date | null)[] = [];

    // 이전 달 빈칸
    for (let i = 0; i < startDayOfWeek; i++) {
      calendar.push(null);
    }

    // 현재 달 날짜
    for (let day = 1; day <= daysInMonth; day++) {
      calendar.push(new Date(year, month, day));
    }

    return calendar;
  };

  // 선택된 날짜의 데이터
  const selectedDateData = selectedDate
    ? groupedByDate[selectedDate] || []
    : [];

  // 페이징 처리
  const totalPages = Math.ceil(selectedDateData.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedData = selectedDateData.slice(startIndex, endIndex);

  // 월 변경
  const changeMonth = (delta: number) => {
    setCurrentMonth(
      new Date(currentMonth.getFullYear(), currentMonth.getMonth() + delta, 1)
    );
  };

  // 페이지 변경
  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  // 날짜 선택 시 페이지 초기화
  const handleDateSelect = (dateStr: string) => {
    setSelectedDate(dateStr);
    setCurrentPage(1);
  };

  // 수정 모달 열기
  const openEditModal = (schedule: UserEducationSchedule) => {
    setEditingSchedule(schedule);
  };

  // 수정 저장
  const handleSave = async () => {
    if (!editingSchedule) return;

    try {
      // 출석 시간에 따라 자동으로 지각 여부 계산
      let isLate = false;
      if (editingSchedule.morning_check_in) {
        const [hour, minute] = editingSchedule.morning_check_in
          .split(":")
          .map(Number);
        // 지각 여부 판단 (10시 1분 이후는 지각)
        isLate = hour > 10 || (hour === 10 && minute > 0);
      }

      const { error } = await supabase
        .from("user_education_schedules")
        .update({
          morning_check_in: editingSchedule.morning_check_in,
          afternoon_check_out: editingSchedule.afternoon_check_out,
          is_late: isLate, // 자동 계산된 지각 여부 사용
        })
        .eq("id", editingSchedule.id);

      if (error) throw error;

      alert("출석 정보가 수정되었습니다.");
      setEditingSchedule(null);
      fetchSchedules();
    } catch (error) {
      logger.error("수정 오류:", error);
      alert("수정에 실패했습니다.");
    }
  };

  // 삭제
  const handleDelete = async (id: string) => {
    if (!confirm("정말 삭제하시겠습니까?")) return;

    try {
      const { error } = await supabase
        .from("user_education_schedules")
        .delete()
        .eq("id", id);

      if (error) throw error;

      alert("삭제되었습니다.");
      fetchSchedules();
    } catch (error) {
      logger.error("삭제 오류:", error);
      alert("삭제에 실패했습니다.");
    }
  };

  if (isLoading || !user) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">로딩 중...</p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>실무교육 관리</h1>
          <p className={styles.subtitle}>참가자 목록 및 출석 현황 관리</p>
        </div>
      </div>

      {/* 필터 */}
      <div className={styles.filterSection}>
        <div className={styles.filterControls}>
          <input
            type="text"
            placeholder="이름, 지점, 팀으로 검색..."
            className={styles.searchInput}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <select
            className={styles.filterSelect}
            value={selectedSession || ""}
            onChange={(e) =>
              setSelectedSession(e.target.value ? Number(e.target.value) : null)
            }
          >
            <option value="">전체 세션</option>
            {Array.from({ length: 20 }, (_, i) => i + 1).map((num) => (
              <option key={num} value={num}>
                {num}회
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 달력 및 리스트 */}
      <div className={styles.contentContainer}>
        {loading ? (
          <div className={styles.loadingContainer}>
            <div className={styles.loadingSpinner}></div>
            <p>데이터를 불러오는 중...</p>
          </div>
        ) : (
          <>
            {/* 달력 */}
            <div className={styles.calendarSection}>
              <div className={styles.calendarHeader}>
                <button
                  onClick={() => changeMonth(-1)}
                  className={styles.monthButton}
                >
                  ◀
                </button>
                <h3 className={styles.monthTitle}>
                  {currentMonth.getFullYear()}년 {currentMonth.getMonth() + 1}월
                </h3>
                <button
                  onClick={() => changeMonth(1)}
                  className={styles.monthButton}
                >
                  ▶
                </button>
              </div>

              <div className={styles.calendar}>
                <div className={styles.weekDays}>
                  {["일", "월", "화", "수", "목", "금", "토"].map((day) => (
                    <div key={day} className={styles.weekDay}>
                      {day}
                    </div>
                  ))}
                </div>

                <div className={styles.calendarGrid}>
                  {generateCalendar().map((date, index) => {
                    if (!date) {
                      return (
                        <div key={index} className={styles.emptyDay}></div>
                      );
                    }

                    // 시간대 변환 없이 로컬 날짜 문자열 생성
                    const dateStr = `${date.getFullYear()}-${String(
                      date.getMonth() + 1
                    ).padStart(2, "0")}-${String(date.getDate()).padStart(
                      2,
                      "0"
                    )}`;
                    const hasData = groupedByDate[dateStr];
                    const isSelected = selectedDate === dateStr;
                    const today = new Date();
                    const todayStr = `${today.getFullYear()}-${String(
                      today.getMonth() + 1
                    ).padStart(2, "0")}-${String(today.getDate()).padStart(
                      2,
                      "0"
                    )}`;
                    const isToday = todayStr === dateStr;

                    return (
                      <div
                        key={index}
                        className={`${styles.calendarDay} ${
                          hasData ? styles.hasData : ""
                        } ${isSelected ? styles.selectedDay : ""} ${
                          isToday ? styles.today : ""
                        }`}
                        onClick={() =>
                          hasData ? handleDateSelect(dateStr) : null
                        }
                      >
                        <span className={styles.dayNumber}>
                          {date.getDate()}
                        </span>
                        {hasData && (
                          <span className={styles.dataCount}>
                            {groupedByDate[dateStr].length}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 선택된 날짜의 리스트 */}
            {selectedDate && (
              <div className={styles.listSection}>
                <div className={styles.listHeader}>
                  <div>
                    <h3 className={styles.listTitle}>{selectedDate}</h3>
                    <p className={styles.listSubtitle}>
                      총 {selectedDateData.length}명
                    </p>
                  </div>
                  <button
                    onClick={() => setSelectedDate(null)}
                    className={styles.closeButton}
                  >
                    닫기
                  </button>
                </div>

                {selectedDateData.length === 0 ? (
                  <div className={styles.emptyState}>
                    <div className={styles.emptyIcon}>📋</div>
                    <h3 className={styles.emptyTitle}>데이터가 없습니다</h3>
                  </div>
                ) : (
                  <>
                    <div className={styles.tableWrapper}>
                      <table className={styles.table}>
                        <thead>
                          <tr>
                            <th>이름</th>
                            <th>지점</th>
                            <th>팀</th>
                            <th>회차</th>
                            <th>세션</th>
                            <th>출석</th>
                            <th>퇴실</th>
                            <th>지각</th>
                            <th>작업</th>
                          </tr>
                        </thead>
                        <tbody>
                          {paginatedData.map((schedule) => (
                            <tr
                              key={schedule.id}
                              className={schedule.is_late ? styles.lateRow : ""}
                            >
                              <td>{schedule.user.name}</td>
                              <td>{schedule.user.branch}</td>
                              <td>{schedule.user.team}</td>
                              <td>
                                <span className={styles.badge}>
                                  {schedule.course_type}
                                </span>
                              </td>
                              <td>{schedule.session_number}회</td>
                              <td>{schedule.morning_check_in || "-"}</td>
                              <td>{schedule.afternoon_check_out || "-"}</td>
                              <td>
                                <span
                                  className={
                                    schedule.is_late
                                      ? styles.lateBadge
                                      : styles.normalBadge
                                  }
                                >
                                  {schedule.is_late ? "지각" : "정상"}
                                </span>
                              </td>
                              <td>
                                <div className={styles.actionButtons}>
                                  <button
                                    onClick={() => openEditModal(schedule)}
                                    className={styles.editButton}
                                  >
                                    수정
                                  </button>
                                  <button
                                    onClick={() => handleDelete(schedule.id)}
                                    className={styles.deleteButton}
                                  >
                                    삭제
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* 페이징 */}
                    {totalPages > 1 && (
                      <div className={styles.pagination}>
                        <div className={styles.paginationContainer}>
                          <button
                            onClick={() => handlePageChange(currentPage - 1)}
                            disabled={currentPage === 1}
                            className={styles.navButton}
                          >
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              viewBox="0 0 24 24"
                              className="line-icon"
                            >
                              <path
                                d="M14.3 17.4c-.2 0-.5-.1-.6-.3l-4.5-4.5c-.4-.4-.4-.9 0-1.3l4.5-4.5c.4-.4.9-.4 1.3 0s.4.9 0 1.3L11 12l3.9 3.9c.4.4.4.9 0 1.3-.2.1-.4.2-.6.2z"
                                fill="#a8b2bc"
                              ></path>
                            </svg>
                          </button>

                          {(() => {
                            const startPage =
                              Math.floor((currentPage - 1) / 10) * 10 + 1;
                            const endPage = Math.min(startPage + 9, totalPages);

                            return (
                              <>
                                {startPage > 1 && (
                                  <>
                                    <button
                                      onClick={() => handlePageChange(1)}
                                      className={`${styles.pageButton} ${styles.pageButtonInactive}`}
                                    >
                                      1
                                    </button>
                                    <span className={styles.ellipsis}>...</span>
                                  </>
                                )}
                                {Array.from(
                                  { length: endPage - startPage + 1 },
                                  (_, i) => startPage + i
                                ).map((page) => (
                                  <button
                                    key={page}
                                    onClick={() => handlePageChange(page)}
                                    className={`${styles.pageButton} ${
                                      currentPage === page
                                        ? styles.pageButtonActive
                                        : styles.pageButtonInactive
                                    }`}
                                  >
                                    {page}
                                  </button>
                                ))}
                                {endPage < totalPages && (
                                  <>
                                    <span className={styles.ellipsis}>...</span>
                                    <button
                                      onClick={() =>
                                        handlePageChange(totalPages)
                                      }
                                      className={`${styles.pageButton} ${styles.pageButtonInactive}`}
                                    >
                                      {totalPages}
                                    </button>
                                  </>
                                )}
                              </>
                            );
                          })()}

                          <button
                            onClick={() => handlePageChange(currentPage + 1)}
                            disabled={currentPage === totalPages}
                            className={styles.navButton}
                          >
                            <svg
                              viewBox="0 0 24 24"
                              xmlns="http://www.w3.org/2000/svg"
                            >
                              <path
                                d="m9.733 17.342c-.23 0-.46-.088-.636-.264-.352-.352-.352-.922 0-1.273l3.896-3.896-3.867-3.867c-.352-.351-.352-.921 0-1.272.352-.352.921-.352 1.272 0l4.504 4.503c.169.168.264.397.264.636s-.096.468-.264.636l-4.534 4.533c-.176.176-.406.264-.636.264z"
                                fill="#b0b8c1"
                              ></path>
                            </svg>
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* 수정 모달 */}
      {editingSchedule && (
        <div className={styles.modalOverlay}>
          <div className={styles.modal}>
            <div className={styles.modalHeader}>
              <h3 className={styles.modalTitle}>출석 정보 수정</h3>
              <button
                onClick={() => setEditingSchedule(null)}
                className={styles.modalClose}
              >
                ✕
              </button>
            </div>

            <div className={styles.modalBody}>
              <div className={styles.modalInfo}>
                <p>
                  <strong>이름:</strong> {editingSchedule.user.name}
                </p>
                <p>
                  <strong>회차:</strong> {editingSchedule.course_type}
                </p>
                <p>
                  <strong>세션:</strong> {editingSchedule.session_number}회
                </p>
                <p>
                  <strong>날짜:</strong> {editingSchedule.date}
                </p>
              </div>

              <div className={styles.formGrid}>
                <div className={styles.formGroup}>
                  <label>출석 시간 (오전)</label>
                  <input
                    type="time"
                    className={styles.timeInput}
                    value={editingSchedule.morning_check_in || ""}
                    onChange={(e) =>
                      setEditingSchedule({
                        ...editingSchedule,
                        morning_check_in: e.target.value || null,
                      })
                    }
                  />
                </div>
                <div className={styles.formGroup}>
                  <label>퇴실 시간 (오후)</label>
                  <input
                    type="time"
                    className={styles.timeInput}
                    value={editingSchedule.afternoon_check_out || ""}
                    onChange={(e) =>
                      setEditingSchedule({
                        ...editingSchedule,
                        afternoon_check_out: e.target.value || null,
                      })
                    }
                  />
                </div>
                <div className={styles.formGroup}>
                  <label>지각 여부</label>
                  <select
                    className={styles.timeInput}
                    value={editingSchedule.is_late ? "true" : "false"}
                    onChange={(e) =>
                      setEditingSchedule({
                        ...editingSchedule,
                        is_late: e.target.value === "true",
                      })
                    }
                  >
                    <option value="false">정상</option>
                    <option value="true">지각</option>
                  </select>
                </div>
              </div>
            </div>

            <div className={styles.modalFooter}>
              <button onClick={handleSave} className={styles.saveButton}>
                저장
              </button>
              <button
                onClick={() => setEditingSchedule(null)}
                className={styles.cancelButton}
              >
                취소
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
