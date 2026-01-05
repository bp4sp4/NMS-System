"use client";

import { useState, useEffect } from "react";
import { X } from "lucide-react";

interface DateRangePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (startDate: string, endDate: string) => void;
  initialStartDate?: string;
  initialEndDate?: string;
}

export default function DateRangePickerModal({
  isOpen,
  onClose,
  onConfirm,
  initialStartDate,
  initialEndDate,
}: DateRangePickerModalProps) {
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [startCalendarDate, setStartCalendarDate] = useState<Date>(new Date());
  const [endCalendarDate, setEndCalendarDate] = useState<Date>(new Date());

  useEffect(() => {
    if (isOpen) {
      // 초기값이 없으면 시작일은 현재 월의 1일, 종료일은 오늘 날짜로 설정
      const today = new Date();
      const firstDayOfMonth = new Date(
        today.getFullYear(),
        today.getMonth(),
        1
      );
      const firstDayStr = formatDate(firstDayOfMonth);
      const todayStr = formatDate(today);

      setStartDate(initialStartDate || firstDayStr);
      setEndDate(initialEndDate || todayStr);

      if (initialStartDate) {
        setStartCalendarDate(new Date(initialStartDate.replace(/\./g, "-")));
      } else {
        setStartCalendarDate(firstDayOfMonth);
      }
      if (initialEndDate) {
        setEndCalendarDate(new Date(initialEndDate.replace(/\./g, "-")));
      } else {
        setEndCalendarDate(today);
      }
    }
  }, [isOpen, initialStartDate, initialEndDate]);

  const formatDate = (date: Date): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}.${month}.${day}`;
  };

  const formatDateForInput = (dateStr: string): string => {
    return dateStr.replace(/\./g, "-");
  };

  const formatDateFromInput = (dateStr: string): string => {
    return dateStr.replace(/-/g, ".");
  };

  const getCalendarDays = (calendarDate: Date) => {
    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startDate = new Date(firstDay);
    startDate.setDate(startDate.getDate() - firstDay.getDay());

    const days: Array<{
      date: Date;
      isCurrentMonth: boolean;
      isToday: boolean;
      dateString: string;
    }> = [];

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let i = 0; i < 42; i++) {
      const date = new Date(startDate.getTime() + i * 24 * 60 * 60 * 1000);
      const isCurrentMonth = date.getMonth() === month;
      const isToday = date.getTime() === today.getTime();
      const dateString = formatDate(date);

      days.push({
        date,
        isCurrentMonth,
        isToday,
        dateString,
      });
    }

    return days;
  };

  const navigateMonth = (
    calendarDate: Date,
    setCalendarDate: (date: Date) => void,
    direction: "prev" | "next"
  ) => {
    const newDate = new Date(calendarDate);
    if (direction === "prev") {
      newDate.setMonth(newDate.getMonth() - 1);
    } else {
      newDate.setMonth(newDate.getMonth() + 1);
    }
    setCalendarDate(newDate);
  };

  const navigateYear = (
    calendarDate: Date,
    setCalendarDate: (date: Date) => void,
    direction: "prev" | "next"
  ) => {
    const newDate = new Date(calendarDate);
    if (direction === "prev") {
      newDate.setFullYear(newDate.getFullYear() - 1);
    } else {
      newDate.setFullYear(newDate.getFullYear() + 1);
    }
    setCalendarDate(newDate);
  };

  const handleDateClick = (dateString: string, isStart: boolean) => {
    if (isStart) {
      setStartDate(dateString);
      setStartCalendarDate(new Date(dateString.replace(/\./g, "-")));
    } else {
      setEndDate(dateString);
      setEndCalendarDate(new Date(dateString.replace(/\./g, "-")));
    }
  };

  const handleConfirm = () => {
    const start = startDate.replace(/\./g, "-");
    const end = endDate.replace(/\./g, "-");
    onConfirm(start, end);
    onClose();
  };

  if (!isOpen) return null;

  const startDays = getCalendarDays(startCalendarDate);
  const endDays = getCalendarDays(endCalendarDate);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#00000070] bg-opacity-50">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl w-[90%] max-w-5xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-xl font-bold text-gray-900 dark:text-white">
            기간선택
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          >
            <X size={24} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6">
          {/* Date Inputs and Calendars */}
          <div className="flex items-start gap-6">
            {/* Left: Year and Month Selectors */}
            <div className="flex flex-col gap-4 w-48">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  연도
                </label>
                <select
                  value={startCalendarDate.getFullYear()}
                  onChange={(e) => {
                    const newDate = new Date(startCalendarDate);
                    newDate.setFullYear(parseInt(e.target.value));
                    setStartCalendarDate(newDate);
                  }}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                >
                  {Array.from({ length: 20 }, (_, i) => 2020 + i).map(
                    (year) => (
                      <option key={year} value={year}>
                        {year}년
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  월
                </label>
                <select
                  value={startCalendarDate.getMonth()}
                  onChange={(e) => {
                    const newDate = new Date(startCalendarDate);
                    newDate.setMonth(parseInt(e.target.value));
                    setStartCalendarDate(newDate);
                  }}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                >
                  {Array.from({ length: 12 }, (_, i) => i).map((month) => (
                    <option key={month} value={month}>
                      {month + 1}월
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Right: Date Inputs and Calendars */}
            <div className="flex-1">
              {/* Date Input Fields */}
              <div className="flex items-center gap-4 mb-4">
                <input
                  type="text"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  placeholder="시작일"
                  className="flex-1 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                />
                <span className="text-gray-500">~</span>
                <input
                  type="text"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  placeholder="종료일"
                  className="flex-1 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                />
              </div>

              {/* Calendars */}
              <div className="grid grid-cols-2 gap-4">
                {/* Start Date Calendar */}
                <div className="p-4 border border-gray-200 dark:border-gray-700 rounded-lg">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() =>
                          navigateYear(
                            startCalendarDate,
                            setStartCalendarDate,
                            "prev"
                          )
                        }
                        className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded"
                      >
                        {"<<"}
                      </button>
                      <button
                        onClick={() =>
                          navigateMonth(
                            startCalendarDate,
                            setStartCalendarDate,
                            "prev"
                          )
                        }
                        className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded"
                      >
                        {"<"}
                      </button>
                    </div>
                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                      {startCalendarDate.getFullYear()}년{" "}
                      {startCalendarDate.getMonth() + 1}월
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() =>
                          navigateMonth(
                            startCalendarDate,
                            setStartCalendarDate,
                            "next"
                          )
                        }
                        className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded"
                      >
                        {">"}
                      </button>
                      <button
                        onClick={() =>
                          navigateYear(
                            startCalendarDate,
                            setStartCalendarDate,
                            "next"
                          )
                        }
                        className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded"
                      >
                        {">>"}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-7 gap-1 mb-2">
                    {["일", "월", "화", "수", "목", "금", "토"].map((day) => (
                      <div
                        key={day}
                        className={`text-center text-xs font-medium py-1 ${
                          day === "일"
                            ? "text-red-500"
                            : day === "토"
                            ? "text-blue-500"
                            : "text-gray-600 dark:text-gray-400"
                        }`}
                      >
                        {day}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {startDays.map((day, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleDateClick(day.dateString, true)}
                        className={`p-2 text-xs rounded ${
                          !day.isCurrentMonth
                            ? "text-gray-300 dark:text-gray-600"
                            : day.isToday
                            ? "bg-blue-500 text-white font-bold"
                            : day.dateString === startDate
                            ? "bg-blue-200 dark:bg-blue-800 text-blue-900 dark:text-blue-100 font-bold"
                            : "hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300"
                        } ${
                          day.date.getDay() === 0
                            ? "text-red-500"
                            : day.date.getDay() === 6
                            ? "text-blue-500"
                            : ""
                        }`}
                      >
                        {day.date.getDate()}
                      </button>
                    ))}
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400 mt-2 text-center">
                    현재일 {formatDate(new Date())}
                  </div>
                </div>

                {/* End Date Calendar */}
                <div className="p-4 border border-gray-200 dark:border-gray-700 rounded-lg">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() =>
                          navigateYear(
                            endCalendarDate,
                            setEndCalendarDate,
                            "prev"
                          )
                        }
                        className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded"
                      >
                        {"<<"}
                      </button>
                      <button
                        onClick={() =>
                          navigateMonth(
                            endCalendarDate,
                            setEndCalendarDate,
                            "prev"
                          )
                        }
                        className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded"
                      >
                        {"<"}
                      </button>
                    </div>
                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                      {endCalendarDate.getFullYear()}년{" "}
                      {endCalendarDate.getMonth() + 1}월
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() =>
                          navigateMonth(
                            endCalendarDate,
                            setEndCalendarDate,
                            "next"
                          )
                        }
                        className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded"
                      >
                        {">"}
                      </button>
                      <button
                        onClick={() =>
                          navigateYear(
                            endCalendarDate,
                            setEndCalendarDate,
                            "next"
                          )
                        }
                        className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded"
                      >
                        {">>"}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-7 gap-1 mb-2">
                    {["일", "월", "화", "수", "목", "금", "토"].map((day) => (
                      <div
                        key={day}
                        className={`text-center text-xs font-medium py-1 ${
                          day === "일"
                            ? "text-red-500"
                            : day === "토"
                            ? "text-blue-500"
                            : "text-gray-600 dark:text-gray-400"
                        }`}
                      >
                        {day}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {endDays.map((day, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleDateClick(day.dateString, false)}
                        className={`p-2 text-xs rounded ${
                          !day.isCurrentMonth
                            ? "text-gray-300 dark:text-gray-600"
                            : day.isToday
                            ? "bg-blue-500 text-white font-bold"
                            : day.dateString === endDate
                            ? "bg-blue-200 dark:bg-blue-800 text-blue-900 dark:text-blue-100 font-bold"
                            : "hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300"
                        } ${
                          day.date.getDay() === 0
                            ? "text-red-500"
                            : day.date.getDay() === 6
                            ? "text-blue-500"
                            : ""
                        }`}
                      >
                        {day.date.getDate()}
                      </button>
                    ))}
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400 mt-2 text-center">
                    현재일 {formatDate(new Date())}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-center p-6 border-t border-gray-200 dark:border-gray-700">
          <button
            onClick={handleConfirm}
            className="px-8 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition-colors"
          >
            확인
          </button>
        </div>
      </div>
    </div>
  );
}
