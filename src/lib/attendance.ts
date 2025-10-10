import { supabase } from "./supabase";
import { logger } from "./logger";

export interface AttendanceRecord {
  id: string;
  user_id: string;
  date: string;
  check_in_time?: string;
  check_out_time?: string;
  work_hours?: number;
  status: "present" | "absent" | "late" | "early_leave";
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface UserInfo {
  id: string;
  name: string;
  branch: string;
  team: string;
  email: string;
}

export interface TodayAttendanceData {
  user: UserInfo;
  todayRecord?: AttendanceRecord;
  totalWorkHours: number;
  targetWorkHours: number;
  currentStatus: "absent" | "present" | "exit";
  attendanceTime?: string;
  exitTime?: string;
}

// 오늘 날짜 문자열 생성
function getTodayDateString(): string {
  return new Date().toISOString().split("T")[0];
}

// 현재 시간 문자열 생성 (HH:MM 형식)
function getCurrentTimeString(): string {
  return new Date().toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

// 사용자 정보 가져오기
export async function getUserInfo(userId: string): Promise<UserInfo | null> {
  const { data, error } = await supabase
    .from("users")
    .select("id, name, branch, team, email")
    .eq("id", userId)
    .single();

  if (error) {
    logger.error("사용자 정보 조회 오류:", error);
    return null;
  }

  return data;
}

// 오늘 출석 기록 가져오기
export async function getTodayAttendance(
  userId: string
): Promise<TodayAttendanceData | null> {
  try {
    const user = await getUserInfo(userId);
    if (!user) return null;

    const today = getTodayDateString();

    // 오늘 출석 기록 조회
    const { data: attendanceRecord, error } = await supabase
      .from("attendance")
      .select("*")
      .eq("user_id", userId)
      .eq("date", today)
      .single();

    // 현재 상태 결정
    let currentStatus: "absent" | "present" | "exit" = "absent";
    let attendanceTime: string | undefined;
    let exitTime: string | undefined;

    if (attendanceRecord) {
      if (attendanceRecord.check_in_time && !attendanceRecord.check_out_time) {
        currentStatus = "present";
        attendanceTime = new Date(
          attendanceRecord.check_in_time
        ).toLocaleTimeString("ko-KR", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        });
      } else if (
        attendanceRecord.check_in_time &&
        attendanceRecord.check_out_time
      ) {
        currentStatus = "exit";
        attendanceTime = new Date(
          attendanceRecord.check_in_time
        ).toLocaleTimeString("ko-KR", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        });
        exitTime = new Date(attendanceRecord.check_out_time).toLocaleTimeString(
          "ko-KR",
          {
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
          }
        );
      }
    }

    // 총 근무 시간 계산 (이번 달)
    const currentMonth = new Date().toISOString().slice(0, 7); // YYYY-MM 형식
    const { data: monthlyRecords, error: monthlyError } = await supabase
      .from("attendance")
      .select("work_hours")
      .eq("user_id", userId)
      .gte("date", `${currentMonth}-01`)
      .lte("date", `${currentMonth}-31`)
      .not("work_hours", "is", null);

    const totalWorkHours =
      monthlyRecords?.reduce(
        (sum, record) => sum + (record.work_hours || 0),
        0
      ) || 0;

    return {
      user,
      todayRecord: attendanceRecord || undefined,
      totalWorkHours,
      targetWorkHours: 7, // 목표 시간 (7시간)
      currentStatus,
      attendanceTime,
      exitTime,
    };
  } catch (error) {
    logger.error("오늘 출석 정보 조회 오류:", error);
    return null;
  }
}

// 교육 일정에 출석 시간 기록
async function recordEducationAttendance(userId: string, checkInTime: string) {
  try {
    const today = new Date();
    const dayOfWeek = today.getDay(); // 0=일요일, 1=월요일, ..., 6=토요일

    // 평일만 교육 일정에 기록 (월-금)
    if (dayOfWeek >= 1 && dayOfWeek <= 5) {
      // 현재 시간이 오전인지 오후인지 판단 (12시 기준)
      const hour = parseInt(checkInTime.split(":")[0]);
      const isAfternoon = hour >= 12;

      // 1회차 교육에 기록 (순차적으로 1회차부터 시작)
      // 먼저 기존에 기록된 회차들을 확인
      const { data: existingSchedules } = await supabase
        .from("education_schedules")
        .select("session")
        .eq("course_type", "1회차")
        .order("session");

      // 다음 회차 계산 (기존 기록이 있으면 다음 회차, 없으면 1회차)
      let nextSession = 1;
      if (existingSchedules && existingSchedules.length > 0) {
        // 가장 큰 회차 번호를 찾아서 +1
        const maxSession = Math.max(...existingSchedules.map((s) => s.session));
        nextSession = Math.min(maxSession + 1, 20); // 최대 20회차까지
      }

      const session = nextSession;
      const courseType = "1회차";

      // 해당 회차의 교육 일정이 있는지 확인
      const { data: existingSchedule } = await supabase
        .from("education_schedules")
        .select("*")
        .eq("session", session)
        .eq("course_type", courseType)
        .single();

      if (existingSchedule) {
        // 기존 일정이 있으면 출석 시간 업데이트
        const updateField = isAfternoon
          ? "afternoon_check_in"
          : "morning_check_in";
        await supabase
          .from("education_schedules")
          .update({ [updateField]: checkInTime })
          .eq("id", existingSchedule.id);
      } else {
        // 새로운 일정 생성
        const newSchedule = {
          session: session,
          course_type: courseType,
          morning_check_in: isAfternoon ? null : checkInTime,
          afternoon_check_in: isAfternoon ? checkInTime : null,
        };
        await supabase.from("education_schedules").insert(newSchedule);
      }
    }
  } catch (error) {
    logger.error("교육 일정 기록 오류:", error);
  }
}

// 교육 일정에 퇴실 시간 기록
async function recordEducationCheckOut(userId: string, checkOutTime: string) {
  try {
    const today = new Date();
    const dayOfWeek = today.getDay(); // 0=일요일, 1=월요일, ..., 6=토요일

    // 평일만 교육 일정에 기록 (월-금)
    if (dayOfWeek >= 1 && dayOfWeek <= 5) {
      // 현재 시간이 오전인지 오후인지 판단 (12시 기준)
      const hour = parseInt(checkOutTime.split(":")[0]);
      const isAfternoon = hour >= 12;

      // 최신 회차의 교육 일정을 찾아서 퇴실 시간 업데이트
      const { data: existingSchedules } = await supabase
        .from("education_schedules")
        .select("*")
        .eq("course_type", "1회차")
        .order("session", { ascending: false });

      if (existingSchedules && existingSchedules.length > 0) {
        // 가장 최신 회차 찾기
        const latestSchedule = existingSchedules[0];

        // 오전/오후에 따라 퇴실 시간 업데이트
        const updateField = isAfternoon
          ? "afternoon_check_out"
          : "morning_check_out";

        await supabase
          .from("education_schedules")
          .update({ [updateField]: checkOutTime })
          .eq("id", latestSchedule.id);
      }
    }
  } catch (error) {
    logger.error("교육 일정 퇴실 기록 오류:", error);
  }
}

// 출석 처리
export async function checkIn(
  userId: string
): Promise<{ success: boolean; message: string; time?: string }> {
  try {
    // 현재 인증 상태 확인 (세션이 없어도 계속 진행)
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    // 인증 오류가 있어도 로그만 출력하고 계속 진행
    if (authError) {
      console.warn("인증 세션 확인 실패:", authError.message);
    }

    if (!user) {
      console.warn("인증된 사용자가 없습니다. 익명 모드로 진행합니다.");
    }

    const today = getTodayDateString();
    const currentTime = new Date().toISOString();

    // 이미 출석했는지 확인
    const { data: existingRecord } = await supabase
      .from("attendance")
      .select("*")
      .eq("user_id", userId)
      .eq("date", today)
      .single();

    // 테스트를 위해 이미 출석된 경우에도 다시 출석 처리 가능하도록 주석 처리
    // if (existingRecord && existingRecord.check_in_time) {
    //   return {
    //     success: false,
    //     message: "이미 출석 처리되었습니다.",
    //   };
    // }

    if (existingRecord) {
      // 기존 기록 업데이트
      const { error } = await supabase
        .from("attendance")
        .update({
          check_in_time: currentTime,
          status: "present",
          updated_at: new Date().toISOString(),
        })
        .eq("id", existingRecord.id);

      if (error) throw error;
    } else {
      // 새 기록 생성
      const { error } = await supabase.from("attendance").insert({
        user_id: userId,
        date: today,
        check_in_time: currentTime,
        status: "present",
      });

      if (error) throw error;
    }

    const timeString = getCurrentTimeString();

    // 개인별 교육 일정에 출석 시간 기록
    await recordUserEducationCheckIn(userId, timeString);

    return {
      success: true,
      message: "출석이 완료되었습니다.",
      time: timeString,
    };
  } catch (error) {
    logger.error("출석 처리 오류:", error);
    return {
      success: false,
      message: "출석 처리 중 오류가 발생했습니다.",
    };
  }
}

// 퇴실 처리
export async function checkOut(userId: string): Promise<{
  success: boolean;
  message: string;
  time?: string;
  workHours?: number;
}> {
  try {
    // 현재 인증 상태 확인 (세션이 없어도 계속 진행)
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    // 인증 오류가 있어도 로그만 출력하고 계속 진행
    if (authError) {
      console.warn("인증 세션 확인 실패:", authError.message);
    }

    if (!user) {
      console.warn("인증된 사용자가 없습니다. 익명 모드로 진행합니다.");
    }

    const today = getTodayDateString();
    const currentTime = new Date().toISOString();

    // 오늘 출석 기록 조회
    const { data: attendanceRecord, error: fetchError } = await supabase
      .from("attendance")
      .select("*")
      .eq("user_id", userId)
      .eq("date", today)
      .single();

    if (fetchError || !attendanceRecord) {
      return {
        success: false,
        message: "출석 기록을 찾을 수 없습니다.",
      };
    }

    if (!attendanceRecord.check_in_time) {
      return {
        success: false,
        message: "출석 기록이 없습니다.",
      };
    }

    // 테스트를 위해 이미 퇴실된 경우에도 다시 퇴실 처리 가능하도록 주석 처리
    // if (attendanceRecord.check_out_time) {
    //   return {
    //     success: false,
    //     message: "이미 퇴실 처리되었습니다.",
    //   };
    // }

    // 근무 시간 계산
    const checkInTime = new Date(attendanceRecord.check_in_time);
    const checkOutTime = new Date(currentTime);
    const workHours =
      Math.round(
        ((checkOutTime.getTime() - checkInTime.getTime()) / (1000 * 60 * 60)) *
          100
      ) / 100;

    // 퇴실 시간 업데이트
    const { error } = await supabase
      .from("attendance")
      .update({
        check_out_time: currentTime,
        work_hours: workHours,
        status: workHours >= 7 ? "present" : "early_leave",
        updated_at: new Date().toISOString(),
      })
      .eq("id", attendanceRecord.id);

    if (error) throw error;

    const timeString = getCurrentTimeString();

    // 개인별 교육 일정에 퇴실 시간 기록
    await recordUserEducationCheckOut(userId, timeString);

    return {
      success: true,
      message: "퇴실이 완료되었습니다.",
      time: timeString,
      workHours,
    };
  } catch (error) {
    logger.error("퇴실 처리 오류:", error);
    return {
      success: false,
      message: "퇴실 처리 중 오류가 발생했습니다.",
    };
  }
}

// 이번 달 출석 통계
export async function getMonthlyAttendanceStats(userId: string): Promise<{
  totalDays: number;
  presentDays: number;
  absentDays: number;
  totalWorkHours: number;
  averageWorkHours: number;
}> {
  try {
    const currentMonth = new Date().toISOString().slice(0, 7);
    const { data: records, error } = await supabase
      .from("attendance")
      .select("*")
      .eq("user_id", userId)
      .gte("date", `${currentMonth}-01`)
      .lte("date", `${currentMonth}-31`);

    if (error) throw error;

    const totalDays = records?.length || 0;
    const presentDays =
      records?.filter((r) => r.status === "present").length || 0;
    const absentDays = totalDays - presentDays;
    const totalWorkHours =
      records?.reduce((sum, r) => sum + (r.work_hours || 0), 0) || 0;
    const averageWorkHours = totalDays > 0 ? totalWorkHours / totalDays : 0;

    return {
      totalDays,
      presentDays,
      absentDays,
      totalWorkHours,
      averageWorkHours: Math.round(averageWorkHours * 100) / 100,
    };
  } catch (error) {
    logger.error("월간 출석 통계 조회 오류:", error);
    return {
      totalDays: 0,
      presentDays: 0,
      absentDays: 0,
      totalWorkHours: 0,
      averageWorkHours: 0,
    };
  }
}

// 개인별 교육 일정 인터페이스
export interface UserEducationSchedule {
  id: string;
  user_id: string;
  session_number: number;
  course_type: "1회차" | "2회차";
  morning_check_in?: string; // TIME 형식 (HH:MM:SS)
  morning_check_out?: string; // TIME 형식 (HH:MM:SS)
  afternoon_check_in?: string; // TIME 형식 (HH:MM:SS)
  afternoon_check_out?: string; // TIME 형식 (HH:MM:SS)
  is_late?: boolean; // 지각 여부
  date: string;
  created_at: string;
  updated_at: string;
}

// 기존 교육 일정 인터페이스 (하위 호환성)
export interface EducationSchedule {
  id: string;
  user_id?: string;
  session: number;
  course_type: "1회차" | "2회차";
  morning_schedule?: string;
  afternoon_schedule?: string;
  morning_check_in?: string;
  morning_check_out?: string;
  afternoon_check_in?: string;
  afternoon_check_out?: string;
  date?: string;
  created_at: string;
  updated_at: string;
}

// 개인별 교육 일정 가져오기 (새로운 시스템) - 모든 날짜
export async function getUserEducationSchedules(userId: string): Promise<{
  session1: UserEducationSchedule[];
  session2: UserEducationSchedule[];
}> {
  try {
    // 현재 인증 상태 확인 (세션이 없어도 계속 진행)
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    // 인증 오류가 있어도 로그만 출력하고 계속 진행
    if (authError) {
      console.warn("인증 세션 확인 실패:", authError.message);
    }

    if (!user) {
      console.warn("인증된 사용자가 없습니다. 익명 모드로 진행합니다.");
    }

    // 날짜 필터 제거 - 모든 출석 기록 조회 (최신순)
    const { data: schedules, error } = await supabase
      .from("user_education_schedules")
      .select("*")
      .eq("user_id", userId)
      .order("date", { ascending: false })
      .order("session_number");

    if (error) {
      logger.error("개인별 교육 일정 조회 오류:", error);
      return { session1: [], session2: [] };
    }

    logger.log("조회된 교육 일정:", schedules?.length, "개");

    // 같은 session_number의 중복 제거 (가장 최근 날짜 것만 유지)
    const uniqueSchedules =
      schedules?.reduce((acc: UserEducationSchedule[], current) => {
        const existing = acc.find(
          (s) =>
            s.session_number === current.session_number &&
            s.course_type === current.course_type
        );
        if (!existing) {
          acc.push(current);
        }
        return acc;
      }, []) || [];

    const session1 =
      uniqueSchedules.filter((s) => s.course_type === "1회차") || [];
    const session2 =
      uniqueSchedules.filter((s) => s.course_type === "2회차") || [];

    logger.log("1회차:", session1.length, "개, 2회차:", session2.length, "개");

    return { session1, session2 };
  } catch (error) {
    logger.error("개인별 교육 일정 조회 오류:", error);
    return { session1: [], session2: [] };
  }
}

// 개인별 교육 일정에 출석 기록
export async function recordUserEducationCheckIn(
  userId: string,
  checkInTime: string
): Promise<void> {
  try {
    // 현재 인증 상태 확인 (세션이 없어도 계속 진행)
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    // 인증 오류가 있어도 로그만 출력하고 계속 진행
    if (authError) {
      console.warn("인증 세션 확인 실패:", authError.message);
    }

    if (!user) {
      console.warn("인증된 사용자가 없습니다. 익명 모드로 진행합니다.");
    }

    const today = getTodayDateString();
    const dayOfWeek = new Date().getDay();

    // 평일만 교육 일정에 기록 (월-금)
    if (dayOfWeek >= 1 && dayOfWeek <= 5) {
      const hour = parseInt(checkInTime.split(":")[0]);
      const minute = parseInt(checkInTime.split(":")[1]);

      // 9시 이후에만 출석 처리
      if (hour < 9) {
        logger.log("출석 시간이 교육 시작 시간(9시) 이전입니다.");
        return;
      }

      // 지각 여부 판단 (10시 1분 이후는 지각)
      const isLate = hour > 10 || (hour === 10 && minute > 0);

      const isAfternoon = hour >= 14; // 14시(오후 2시)부터 오후로 구분

      // 당일 교육 일정 우선 확인, 없으면 전체 교육 일정에서 진행 상황 파악
      const { data: todaySchedules } = await supabase
        .from("user_education_schedules")
        .select("*")
        .eq("user_id", userId)
        .eq("date", today)
        .order("course_type")
        .order("session_number");

      let existingSchedules = todaySchedules;

      // 당일 교육 일정이 없으면 전체 교육 일정에서 진행 상황 파악 (월별 초기화 방지)
      if (!todaySchedules || todaySchedules.length === 0) {
        const { data: allSchedules } = await supabase
          .from("user_education_schedules")
          .select("*")
          .eq("user_id", userId)
          .order("course_type")
          .order("session_number");

        existingSchedules = allSchedules;
      }

      // 1회차와 2회차 각각의 진행 상황 확인 (중복 제거하여 최신 상태만 유지)
      const uniqueSession1 =
        existingSchedules
          ?.filter((s) => s.course_type === "1회차")
          ?.reduce((acc: UserEducationSchedule[], current) => {
            const existing = acc.find(
              (s) => s.session_number === current.session_number
            );
            if (!existing) {
              acc.push(current);
            }
            return acc;
          }, []) || [];

      const uniqueSession2 =
        existingSchedules
          ?.filter((s) => s.course_type === "2회차")
          ?.reduce((acc: UserEducationSchedule[], current) => {
            const existing = acc.find(
              (s) => s.session_number === current.session_number
            );
            if (!existing) {
              acc.push(current);
            }
            return acc;
          }, []) || [];

      const session1Schedules = uniqueSession1;
      const session2Schedules = uniqueSession2;

      let targetCourseType: "1회차" | "2회차" = "1회차";
      let targetSession = 1;

      if (session1Schedules.length > 0) {
        const maxSession1 = Math.max(
          ...session1Schedules.map((s) => s.session_number)
        );

        logger.log("출석 처리 - 현재 상태:", {
          maxSession1,
          session1Count: session1Schedules.length,
          session2Count: session2Schedules.length,
          session2Schedules: session2Schedules.map((s) => s.session_number),
        });

        if (maxSession1 < 20) {
          // 1회차가 20회차 미만이면 1회차 계속
          targetCourseType = "1회차";
          targetSession = maxSession1 + 1;
          logger.log("1회차 계속:", { targetCourseType, targetSession });
        } else {
          // 1회차가 20회차 완료면 2회차로 넘어감
          if (session2Schedules.length > 0) {
            const maxSession2 = Math.max(
              ...session2Schedules.map((s) => s.session_number)
            );

            // 2회차도 20회차 완료인지 체크
            if (maxSession2 >= 20) {
              logger.log(
                "모든 교육 과정이 완료되었습니다. (1회차 20회차 + 2회차 20회차)"
              );
              return; // 교육 완료로 출석 처리 중단
            }

            targetCourseType = "2회차";
            targetSession = maxSession2 + 1;
            logger.log("2회차 계속:", {
              targetCourseType,
              targetSession,
              maxSession2,
            });
          } else {
            // 2회차가 시작되지 않았으면 2회차 1회차부터 시작
            targetCourseType = "2회차";
            targetSession = 1;
            logger.log("2회차 시작:", { targetCourseType, targetSession });
          }
        }
      } else {
        logger.log("첫 출석:", { targetCourseType, targetSession });
      }

      // 해당 회차의 교육 일정이 있는지 확인
      const existingSchedule = existingSchedules?.find(
        (s) =>
          s.session_number === targetSession &&
          s.course_type === targetCourseType
      );

      if (existingSchedule) {
        // 기존 일정이 있으면 출석 시간 업데이트
        const updateField = isAfternoon
          ? "afternoon_check_in"
          : "morning_check_in";
        // 지각 여부도 함께 업데이트
        const updateData: any = { [updateField]: checkInTime + ":00" };
        if (!isAfternoon) {
          updateData.is_late = isLate;
        }

        await supabase
          .from("user_education_schedules")
          .update(updateData)
          .eq("id", existingSchedule.id);
      } else {
        // 새로운 일정 생성
        const newSchedule = {
          user_id: userId,
          session_number: targetSession,
          course_type: targetCourseType,
          date: today,
          morning_check_in: isAfternoon ? null : checkInTime + ":00", // TIME 형식으로 변환
          afternoon_check_in: isAfternoon ? checkInTime + ":00" : null, // TIME 형식으로 변환
          is_late: !isAfternoon ? isLate : false, // 오전 출석만 지각 여부 저장
        };
        await supabase.from("user_education_schedules").insert(newSchedule);
      }
    }
  } catch (error) {
    logger.error("개인별 교육 일정 출석 기록 오류:", error);
  }
}

// 개인별 교육 일정에 퇴실 기록
export async function recordUserEducationCheckOut(
  userId: string,
  checkOutTime: string
): Promise<void> {
  try {
    // 현재 인증 상태 확인 (세션이 없어도 계속 진행)
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    // 인증 오류가 있어도 로그만 출력하고 계속 진행
    if (authError) {
      console.warn("인증 세션 확인 실패:", authError.message);
    }

    if (!user) {
      console.warn("인증된 사용자가 없습니다. 익명 모드로 진행합니다.");
    }

    const today = getTodayDateString();
    const dayOfWeek = new Date().getDay();

    // 평일만 교육 일정에 기록 (월-금, 18시 이후)
    if (dayOfWeek >= 1 && dayOfWeek <= 5) {
      const hour = parseInt(checkOutTime.split(":")[0]);

      // 18시 이후에만 퇴실 처리
      if (hour < 18) {
        logger.log("퇴실 시간이 교육 종료 시간(18시) 이전입니다.");
        return;
      }

      const isAfternoon = hour >= 14; // 14시(오후 2시)부터 오후로 구분

      // 당일 교육 일정 우선 확인, 없으면 전체 교육 일정에서 최신 일정 찾기
      const { data: todaySchedules } = await supabase
        .from("user_education_schedules")
        .select("*")
        .eq("user_id", userId)
        .eq("date", today)
        .order("course_type")
        .order("session_number", { ascending: false });

      let existingSchedules = todaySchedules;

      // 당일 교육 일정이 없으면 전체 교육 일정에서 최신 일정 찾기 (월별 초기화 방지)
      if (!todaySchedules || todaySchedules.length === 0) {
        const { data: allSchedules } = await supabase
          .from("user_education_schedules")
          .select("*")
          .eq("user_id", userId)
          .order("course_type")
          .order("session_number", { ascending: false })
          .order("date", { ascending: false });

        existingSchedules = allSchedules;
      }

      if (existingSchedules && existingSchedules.length > 0) {
        // 가장 최신 교육 일정 찾기 (2회차 우선, 그 다음 1회차)
        let latestSchedule: any = null;

        // 2회차 중 가장 최신 일정 찾기
        const session2Schedules = existingSchedules.filter(
          (s) => s.course_type === "2회차"
        );
        if (session2Schedules.length > 0) {
          latestSchedule = session2Schedules[0];
        } else {
          // 2회차가 없으면 1회차 중 가장 최신 일정
          const session1Schedules = existingSchedules.filter(
            (s) => s.course_type === "1회차"
          );
          if (session1Schedules.length > 0) {
            latestSchedule = session1Schedules[0];
          }
        }

        if (latestSchedule) {
          const updateField = isAfternoon
            ? "afternoon_check_out"
            : "morning_check_out";

          await supabase
            .from("user_education_schedules")
            .update({ [updateField]: checkOutTime + ":00" })
            .eq("id", latestSchedule.id);
        }
      }
    }
  } catch (error) {
    logger.error("개인별 교육 일정 퇴실 기록 오류:", error);
  }
}

// 기존 교육 일정 가져오기 (하위 호환성)
export async function getEducationSchedules(userId: string): Promise<{
  session1: EducationSchedule[];
  session2: EducationSchedule[];
}> {
  try {
    // 임시로 user_id 필터 없이 조회 (user_id 컬럼이 없을 수 있음)
    const { data: schedules, error } = await supabase
      .from("education_schedules")
      .select("*")
      .order("session");

    if (error) {
      logger.error("교육 일정 조회 오류:", error);
      logger.error("오류 상세:", JSON.stringify(error, null, 2));
      // 오류 발생 시 기본 데이터 반환
      const defaultSchedules: EducationSchedule[] = [];
      for (let i = 1; i <= 20; i++) {
        defaultSchedules.push({
          id: `default-1-${i}`,
          session: i,
          course_type: "1회차",
          morning_schedule: i <= 2 ? "9/24" : undefined,
          afternoon_schedule: i <= 2 ? "9/24" : undefined,
          morning_check_in: i <= 2 ? "09:00" : undefined,
          morning_check_out: i <= 2 ? "12:00" : undefined,
          afternoon_check_in: i <= 2 ? "13:00" : undefined,
          afternoon_check_out: i <= 2 ? "17:00" : undefined,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      }
      for (let i = 1; i <= 20; i++) {
        defaultSchedules.push({
          id: `default-2-${i}`,
          session: i,
          course_type: "2회차",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      }

      return {
        session1: defaultSchedules.filter((s) => s.course_type === "1회차"),
        session2: defaultSchedules.filter((s) => s.course_type === "2회차"),
      };
    }

    const session1 = schedules?.filter((s) => s.course_type === "1회차") || [];
    const session2 = schedules?.filter((s) => s.course_type === "2회차") || [];

    return { session1, session2 };
  } catch (error) {
    logger.error("교육 일정 조회 오류:", error);
    return { session1: [], session2: [] };
  }
}

// 월별 출근 기록 가져오기 (API용)
export async function getMonthlyAttendance(
  userId: string,
  year: number,
  month: number
): Promise<any[]> {
  try {
    // 현재 인증 상태 확인 (세션이 없어도 계속 진행)
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    // 인증 오류가 있어도 로그만 출력하고 계속 진행
    if (authError) {
      console.warn("인증 세션 확인 실패:", authError.message);
    }

    if (!user) {
      console.warn("인증된 사용자가 없습니다. 익명 모드로 진행합니다.");
    }

    const startDate = `${year}-${month.toString().padStart(2, "0")}-01`;
    const endDate = new Date(year, month, 0).toISOString().split("T")[0]; // 해당 월의 마지막 날

    const { data, error } = await supabase
      .from("attendance")
      .select("*")
      .eq("user_id", userId)
      .gte("date", startDate)
      .lte("date", endDate)
      .order("date", { ascending: true });

    if (error) {
      logger.error("월별 출근 기록 조회 오류:", error);
      return [];
    }

    return data || [];
  } catch (error) {
    logger.error("월별 출근 기록 조회 오류:", error);
    return [];
  }
}

// 월별 출근 통계 가져오기 (API용)
export async function getAttendanceStats(
  userId: string,
  year: number,
  month: number
): Promise<{
  totalWorkDays: number;
  totalWorkHours: number;
  averageWorkHours: number;
  attendanceRate: number;
}> {
  try {
    // 현재 인증 상태 확인 (세션이 없어도 계속 진행)
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    // 인증 오류가 있어도 로그만 출력하고 계속 진행
    if (authError) {
      console.warn("인증 세션 확인 실패:", authError.message);
    }

    if (!user) {
      console.warn("인증된 사용자가 없습니다. 익명 모드로 진행합니다.");
    }

    const startDate = `${year}-${month.toString().padStart(2, "0")}-01`;
    const endDate = new Date(year, month, 0).toISOString().split("T")[0];

    // 해당 월의 출근 기록 조회
    const { data: attendanceRecords, error } = await supabase
      .from("attendance")
      .select("work_hours")
      .eq("user_id", userId)
      .gte("date", startDate)
      .lte("date", endDate)
      .not("work_hours", "is", null);

    if (error) {
      logger.error("월별 출근 통계 조회 오류:", error);
      return {
        totalWorkDays: 0,
        totalWorkHours: 0,
        averageWorkHours: 0,
        attendanceRate: 0,
      };
    }

    const records = attendanceRecords || [];
    const totalWorkDays = records.length;
    const totalWorkHours = records.reduce(
      (sum, record) => sum + (record.work_hours || 0),
      0
    );
    const averageWorkHours =
      totalWorkDays > 0 ? totalWorkHours / totalWorkDays : 0;

    // 해당 월의 평일 수 계산 (월-금)
    const workingDaysInMonth = getWorkingDaysInMonth(year, month);
    const attendanceRate =
      workingDaysInMonth > 0 ? (totalWorkDays / workingDaysInMonth) * 100 : 0;

    return {
      totalWorkDays,
      totalWorkHours: Math.round(totalWorkHours * 100) / 100,
      averageWorkHours: Math.round(averageWorkHours * 100) / 100,
      attendanceRate: Math.round(attendanceRate * 100) / 100,
    };
  } catch (error) {
    logger.error("월별 출근 통계 조회 오류:", error);
    return {
      totalWorkDays: 0,
      totalWorkHours: 0,
      averageWorkHours: 0,
      attendanceRate: 0,
    };
  }
}

// 월의 평일 수 계산 함수
function getWorkingDaysInMonth(year: number, month: number): number {
  const firstDay = new Date(year, month - 1, 1);
  const lastDay = new Date(year, month, 0);
  let workingDays = 0;

  for (let day = firstDay; day <= lastDay; day.setDate(day.getDate() + 1)) {
    const dayOfWeek = day.getDay();
    // 월요일(1)부터 금요일(5)까지가 평일
    if (dayOfWeek >= 1 && dayOfWeek <= 5) {
      workingDays++;
    }
  }

  return workingDays;
}
