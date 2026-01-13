"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";

interface ExcelTableProps {
  rows: Array<Partial<any>>;
  setRows: (rows: Array<Partial<any>>) => void;
  user: any;
  onDeleteRows?: (rowIndices: number[]) => void;
  showCheckboxes?: boolean;
  teamLeaderMap?: Record<string, string>;
  userPermission?: string | null;
}

const ExcelTable: React.FC<ExcelTableProps> = ({
  rows,
  setRows,
  user,
  onDeleteRows,
  showCheckboxes = false,
  teamLeaderMap = {},
  userPermission = null,
}) => {
  const [selectedCell, setSelectedCell] = useState<{
    row: number;
    col: number;
  } | null>(null);
  const [selectedRange, setSelectedRange] = useState<{
    startRow: number;
    startCol: number;
    endRow: number;
    endCol: number;
  } | null>(null);
  const [selectedCells, setSelectedCells] = useState<Set<string>>(new Set()); // 비연속 개별 셀 선택 (예: "0,0", "2,3")
  const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set());
  const [isSelecting, setIsSelecting] = useState(false);
  const [dragStartPos, setDragStartPos] = useState<{
    row: number;
    col: number;
  } | null>(null); // 드래그 시작 위치
  const [editingCell, setEditingCell] = useState<{
    row: number;
    col: number;
  } | null>(null);
  const [editValue, setEditValue] = useState<string>("");
  const [copiedCells, setCopiedCells] = useState<string[][]>([]);
  const [autocompleteVisible, setAutocompleteVisible] = useState<{
    row: number;
    col: number;
  } | null>(null);
  const [autocompleteOptions, setAutocompleteOptions] = useState<string[]>([]);
  const [autocompleteFilter, setAutocompleteFilter] = useState<string>("");
  const [autocompleteSelectedIndex, setAutocompleteSelectedIndex] =
    useState<number>(0);
  const autocompleteTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const selectRef = useRef<HTMLSelectElement>(null);
  const autocompleteRef = useRef<HTMLDivElement>(null);

  // 기관 목록 (crm/page.tsx의 리스트와 동일)
  const allowedInstitutions = [
    "서사평",
    "서사평대면",
    "올티칭",
    "해밀",
    "이젠에듀",
    "이젠대면",
    "올패스",
    "라인원격",
    "케이스터디",
    "케이스원격",
    "에이스",
    "뉴엠경찰",
    "뉴엠소방",
    "뉴엠전기",
    "뉴엠한국어",
    "서사에",
    "아이티뱅크",
    "영산대",
    "이젠문헌정보",
  ];

  // 과정분류 목록
  const courseTypes = ["학점은행제"];

  // 세부과정 목록
  const courses = [
    "사회복지사2급",
    "보육교사2급",
    "평생교육사2급",
    "한국어교원2급",
    "정사서2급",
    "아동학사",
    "아동가족",
    "경영학사",
    "사회복지학사",
    "미용학",
    "청지사",
    "장애보육",
    "컴퓨터공학",
    "전기공학",
  ];

  // 최종학력 목록
  const educationOptions = [
    "고등학교 졸업",
    "2년제 졸업",
    "3년제 졸업",
    "4년제 졸업",
    "중퇴자",
  ];

  // 지역 목록
  const regionOptions = [
    "서울",
    "부산",
    "대구",
    "인천",
    "광주",
    "대전",
    "울산",
    "세종",
    "경기",
    "강원",
    "충북",
    "충남",
    "전북",
    "전남",
    "경북",
    "경남",
    "제주",
  ];

  // 세부지역 목록 (모든 지역의 세부지역 통합)
  const subRegionOptions = [
    // 서울
    "강남구",
    "강동구",
    "강북구",
    "강서구",
    "관악구",
    "광진구",
    "구로구",
    "금천구",
    "노원구",
    "도봉구",
    "동대문구",
    "동작구",
    "마포구",
    "서대문구",
    "서초구",
    "성동구",
    "성북구",
    "송파구",
    "양천구",
    "영등포구",
    "용산구",
    "은평구",
    "종로구",
    "중구",
    "중랑구",
    // 부산
    "중구",
    "서구",
    "동구",
    "영도구",
    "부산진구",
    "동래구",
    "남구",
    "북구",
    "해운대구",
    "사하구",
    "금정구",
    "강서구",
    "연제구",
    "수영구",
    "사상구",
    "기장군",
    // 대구
    "중구",
    "동구",
    "서구",
    "남구",
    "북구",
    "수성구",
    "달서구",
    "달성군",
    // 인천
    "중구",
    "동구",
    "미추홀구",
    "연수구",
    "남동구",
    "부평구",
    "계양구",
    "서구",
    "강화군",
    "옹진군",
    // 광주
    "동구",
    "서구",
    "남구",
    "북구",
    "광산구",
    // 대전
    "동구",
    "중구",
    "서구",
    "유성구",
    "대덕구",
    // 울산
    "중구",
    "남구",
    "동구",
    "북구",
    "울주군",
    // 세종
    "조치원읍",
    "연서면",
    "장군면",
    "전의면",
    "세종시",
    // 경기
    "수원시",
    "고양시",
    "용인시",
    "성남시",
    "부천시",
    "화성시",
    "안산시",
    "남양주시",
    "안양시",
    "평택시",
    "시흥시",
    "파주시",
    "의정부시",
    "김포시",
    "광주시",
    "광명시",
    "군포시",
    "하남시",
    "오산시",
    "양주시",
    "이천시",
    "구리시",
    "안성시",
    "포천시",
    "의왕시",
    "양평군",
    "여주시",
    "동두천시",
    "가평군",
    "과천시",
    "연천군",
    // 강원
    "춘천시",
    "원주시",
    "강릉시",
    "동해시",
    "태백시",
    "속초시",
    "삼척시",
    "홍천군",
    "횡성군",
    "영월군",
    "평창군",
    "정선군",
    "철원군",
    "화천군",
    "양구군",
    "인제군",
    "고성군",
    "양양군",
    // 충북
    "청주시",
    "충주시",
    "제천시",
    "보은군",
    "옥천군",
    "영동군",
    "증평군",
    "진천군",
    "괴산군",
    "음성군",
    "단양군",
    // 충남
    "천안시",
    "공주시",
    "보령시",
    "아산시",
    "서산시",
    "논산시",
    "계룡시",
    "당진시",
    "금산군",
    "부여군",
    "서천군",
    "청양군",
    "홍성군",
    "예산군",
    "태안군",
    // 전북
    "전주시",
    "군산시",
    "익산시",
    "정읍시",
    "남원시",
    "김제시",
    "완주군",
    "진안군",
    "무주군",
    "장수군",
    "임실군",
    "순창군",
    "고창군",
    "부안군",
    // 전남
    "목포시",
    "여수시",
    "순천시",
    "나주시",
    "광양시",
    "담양군",
    "곡성군",
    "구례군",
    "고흥군",
    "보성군",
    "화순군",
    "장흥군",
    "강진군",
    "해남군",
    "영암군",
    "무안군",
    "함평군",
    "영광군",
    "장성군",
    "완도군",
    "진도군",
    "신안군",
    // 경북
    "포항시",
    "경주시",
    "김천시",
    "안동시",
    "구미시",
    "영주시",
    "영천시",
    "상주시",
    "문경시",
    "경산시",
    "군위군",
    "의성군",
    "청송군",
    "영양군",
    "영덕군",
    "청도군",
    "고령군",
    "성주군",
    "칠곡군",
    "예천군",
    "봉화군",
    "울진군",
    "울릉군",
    // 경남
    "창원시",
    "진주시",
    "통영시",
    "사천시",
    "김해시",
    "밀양시",
    "거제시",
    "양산시",
    "의령군",
    "함안군",
    "창녕군",
    "고성군",
    "남해군",
    "하동군",
    "산청군",
    "함양군",
    "거창군",
    "합천군",
    // 제주
    "제주시",
    "서귀포시",
  ];

  // 특이사항 옵션 목록
  const specialNoteOptions = ["-", "단체건", "누락", "국가유공자", "인수인계"];

  // teamLeaderMap이 제공되면 manager와 teamLeader 컬럼 추가
  const hasTeamLeaderMap = Object.keys(teamLeaderMap).length > 0;

  // 컬럼 정의
  const columns = [
    // 등록일자는 마스터 어드민일 때 맨 앞에 표시
    ...(userPermission === "master_admin"
      ? [{ key: "registrationDate", label: "등록일자", type: "text", width: 130 }]
      : []),
    ...(hasTeamLeaderMap
      ? [
          { key: "manager", label: "담당자", type: "text", width: 120 },
          { key: "teamLeader", label: "소속팀장", type: "text", width: 120 },
        ]
      : []),
    { key: "courseType", label: "과정분류", type: "text", width: 120 },
    { key: "course", label: "세부과정", type: "text", width: 120 },
    { key: "institution", label: "기관명", type: "text", width: 150 },
    { key: "classStartDate", label: "개강반", type: "text", width: 130 },
    { key: "studentId", label: "학생ID", type: "text", width: 100 },
    { key: "customerName", label: "고객명", type: "text", width: 120 },
    { key: "contact", label: "연락처", type: "text", width: 130 },
    { key: "education", label: "최종학력", type: "text", width: 120 },
    { key: "region", label: "지역", type: "text", width: 100 },
    { key: "subRegion", label: "세부지역", type: "text", width: 120 },
    {
      key: "practiceScheduledDate",
      label: "실습예정일",
      type: "text",
      width: 130,
    },
    { key: "paymentDate", label: "결제일자", type: "text", width: 130 },
    { key: "paymentAmount", label: "결제금액", type: "number", width: 120 },
    { key: "subjectCount", label: "과목수", type: "number", width: 80 },
    { key: "specialNote", label: "특이사항", type: "select", width: 120 },
    { key: "notes", label: "기재사항", type: "text", width: 150 },
  ];

  // teamLeader 가져오기 함수
  const getTeamLeader = (manager: string): string => {
    if (!manager) return "-";
    return teamLeaderMap[manager.trim()] ?? "-";
  };

  // 셀 값 가져오기
  const getCellValue = (row: Partial<any>, colKey: string): string => {
    if (colKey === "subjectCount") {
      return String(
        (row.subjectTheoryCount || 0) +
          (row.subjectFaceToFaceCount || 0) +
          (row.subjectPracticeCount || 0)
      );
    }
    if (colKey === "paymentAmount") {
      return row.paymentAmount ? String(row.paymentAmount) : "";
    }
    if (colKey === "specialNote") {
      return (row.specialNote as string) || "-";
    }
    if (colKey === "teamLeader") {
      // teamLeader는 manager에서 자동 계산
      return getTeamLeader(row.manager as string);
    }
    if (colKey === "registrationDate") {
      // 등록일자는 한글 형식으로 표시 (YYYY년 MM월 DD일)
      if (row.registrationDate) {
        const dateStr = row.registrationDate as string;
        // YYYY-MM-DD 형식인 경우 한글 형식으로 변환
        if (dateStr.match(/^\d{4}-\d{2}-\d{2}$/)) {
          const [year, month, day] = dateStr.split("-");
          return `${year}년 ${parseInt(month)}월 ${parseInt(day)}일`;
        }
        // 이미 한글 형식인 경우 그대로 반환
        return dateStr;
      }
      // created_at이 있으면 변환 (UTC 시간 사용)
      if ((row as any).created_at) {
        const date = new Date((row as any).created_at);
        const year = date.getUTCFullYear();
        const month = date.getUTCMonth() + 1;
        const day = date.getUTCDate();
        return `${year}년 ${month}월 ${day}일`;
      }
      return "";
    }
    return (row[colKey] as string) || "";
  };

  // 날짜 포맷팅 함수 (20nn-nn-nn 형식)
  const formatDate = (value: string): string => {
    const numbers = value.replace(/[^0-9]/g, "");
    if (numbers.length <= 4) {
      return numbers;
    } else if (numbers.length <= 6) {
      return `${numbers.slice(0, 4)}-${numbers.slice(4)}`;
    } else {
      return `${numbers.slice(0, 4)}-${numbers.slice(4, 6)}-${numbers.slice(
        6,
        8
      )}`;
    }
  };

  // 실습예정일 포맷팅 함수 (25년도 n학기 n월 형식)
  const formatPracticeDate = (value: string): string => {
    const numbers = value.replace(/[^0-9]/g, "");
    // 숫자가 없으면 빈 문자열 반환 (삭제 가능하도록)
    if (numbers.length === 0) {
      return "";
    } else if (numbers.length <= 2) {
      return numbers;
    } else if (numbers.length <= 3) {
      return `${numbers.slice(0, 2)}년도 ${numbers.slice(2)}학기`;
    } else {
      return `${numbers.slice(0, 2)}년도 ${numbers.slice(
        2,
        3
      )}학기 ${numbers.slice(3, 5)}월`;
    }
  };

  // 연락처 포맷팅 함수 (010-nnnn-nnnn 형식)
  const formatPhone = (value: string): string => {
    const numbers = value.replace(/[^0-9]/g, "");
    if (numbers.length <= 3) {
      return numbers;
    } else if (numbers.length <= 7) {
      return `${numbers.slice(0, 3)}-${numbers.slice(3)}`;
    } else {
      return `${numbers.slice(0, 3)}-${numbers.slice(3, 7)}-${numbers.slice(
        7,
        11
      )}`;
    }
  };

  // 셀 값 설정하기
  const setCellValue = (rowIndex: number, colKey: string, value: string) => {
    const updatedRows = [...rows];
    const row = { ...updatedRows[rowIndex] };

    // 빈 값은 빈 문자열로 저장 (trim 처리)
    const trimmedValue = value != null ? String(value).trim() : "";

    if (colKey === "subjectCount") {
      const numValue = parseInt(trimmedValue) || 0;
      row.subjectTheoryCount = numValue;
      row.subjectFaceToFaceCount = 0;
      row.subjectPracticeCount = 0;
    } else if (colKey === "paymentAmount") {
      const numValue = parseInt(trimmedValue.replace(/[^0-9]/g, "")) || 0;
      row.paymentAmount = numValue;
    } else if (colKey === "contact") {
      // 연락처 포맷팅 (010-nnnn-nnnn) - 빈 값은 빈 문자열로 저장
      row.contact = trimmedValue === "" ? "" : formatPhone(trimmedValue);
    } else if (colKey === "practiceScheduledDate") {
      // 실습예정일 포맷팅 (00년도 0학기 00월)
      row[colKey] = formatPracticeDate(trimmedValue);
    } else if (colKey === "paymentDate" || colKey === "classStartDate") {
      // 날짜 포맷팅 (20nn-nn-nn)
      row[colKey] = formatDate(trimmedValue);
    } else if (colKey === "registrationDate") {
      // 등록일자는 한글 형식(YYYY년 MM월 DD일)을 YYYY-MM-DD로 변환하여 저장
      if (trimmedValue) {
        // 한글 형식인 경우 (예: "2025년 12월 30일")
        const koreanMatch = trimmedValue.match(/(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일/);
        if (koreanMatch) {
          const year = koreanMatch[1];
          const month = koreanMatch[2].padStart(2, "0");
          const day = koreanMatch[3].padStart(2, "0");
          row[colKey] = `${year}-${month}-${day}`;
        } else if (trimmedValue.match(/^\d{4}-\d{2}-\d{2}$/)) {
          // 이미 YYYY-MM-DD 형식인 경우 그대로 저장
          row[colKey] = trimmedValue;
        } else {
          // 형식이 맞지 않으면 그대로 저장 (나중에 검증)
          row[colKey] = trimmedValue;
        }
      } else {
        row[colKey] = "";
      }
    } else if (colKey === "specialNote") {
      // 특이사항은 셀렉트박스 값 그대로 저장
      (row as any)[colKey] = trimmedValue || "-";
    } else if (colKey === "manager") {
      // 담당자 입력 시 소속팀장 자동 설정
      (row as any)[colKey] = trimmedValue;
      // teamLeader 자동 계산 (읽기 전용이지만 값은 저장)
      (row as any).teamLeader = getTeamLeader(trimmedValue);
    } else if (colKey === "teamLeader") {
      // teamLeader는 읽기 전용이므로 변경 불가
      // 아무것도 하지 않음
    } else {
      // 일반 필드는 빈 값도 빈 문자열로 저장
      (row as any)[colKey] = trimmedValue;
    }

    updatedRows[rowIndex] = row;
    setRows(updatedRows);
  };

  // 자동완성 표시 함수
  const showAutocomplete = (
    rowIndex: number,
    colIndex: number,
    cellValue: string = ""
  ) => {
    // 드래그 중이면 자동완성 표시하지 않음
    if (isSelecting) {
      return;
    }

    // 기존 타이머 취소 (드롭다운이 사라지지 않도록)
    if (autocompleteTimeoutRef.current) {
      clearTimeout(autocompleteTimeoutRef.current);
      autocompleteTimeoutRef.current = null;
    }

    const colKey = columns[colIndex].key;
    if (colKey === "courseType") {
      setAutocompleteFilter(cellValue || "");
      setAutocompleteOptions(courseTypes);
      setAutocompleteSelectedIndex(0);
      setAutocompleteVisible({ row: rowIndex, col: colIndex });
    } else if (colKey === "course") {
      setAutocompleteFilter(cellValue || "");
      setAutocompleteOptions(courses);
      setAutocompleteSelectedIndex(0);
      setAutocompleteVisible({ row: rowIndex, col: colIndex });
    } else if (colKey === "institution") {
      setAutocompleteFilter(cellValue || "");
      setAutocompleteOptions(allowedInstitutions);
      setAutocompleteSelectedIndex(0);
      setAutocompleteVisible({ row: rowIndex, col: colIndex });
    } else if (colKey === "education") {
      setAutocompleteFilter(cellValue || "");
      setAutocompleteOptions(educationOptions);
      setAutocompleteSelectedIndex(0);
      setAutocompleteVisible({ row: rowIndex, col: colIndex });
    } else if (colKey === "region") {
      setAutocompleteFilter(cellValue || "");
      setAutocompleteOptions(regionOptions);
      setAutocompleteSelectedIndex(0);
      setAutocompleteVisible({ row: rowIndex, col: colIndex });
    } else if (colKey === "subRegion") {
      setAutocompleteFilter(cellValue || "");
      setAutocompleteOptions(subRegionOptions);
      setAutocompleteSelectedIndex(0);
      setAutocompleteVisible({ row: rowIndex, col: colIndex });
    } else {
      // 자동완성이 없는 필드는 숨김
      setAutocompleteVisible(null);
    }
  };

  // 셀 선택 - 클릭하면 바로 편집 시작
  const handleCellClick = (
    rowIndex: number,
    colIndex: number,
    e?: React.MouseEvent
  ) => {
    if (columns[colIndex].key === "save") return;
    if (columns[colIndex].key === "teamLeader") return; // teamLeader는 편집 불가
    // 등록일자는 마스터 어드민만 편집 가능
    if (columns[colIndex].key === "registrationDate" && userPermission !== "master_admin") return;

    // 다른 셀을 클릭할 때 현재 편집 중인 셀의 값을 먼저 저장
    if (
      editingCell &&
      (editingCell.row !== rowIndex || editingCell.col !== colIndex)
    ) {
      const currentColKey = columns[editingCell.col].key;
      // input 요소에서 현재 값을 직접 가져와서 저장
      if (inputRef.current) {
        const currentValue = inputRef.current.value;
        setCellValue(editingCell.row, currentColKey, currentValue);
      } else if (editValue !== undefined && editValue !== null) {
        // input이 없으면 editValue 사용
        setCellValue(editingCell.row, currentColKey, editValue);
      }
    }

    // Ctrl/Cmd 키를 누른 상태면 비연속 개별 셀 선택 (엑셀 방식)
    else if (e?.ctrlKey || e?.metaKey) {
      const cellKey = `${rowIndex},${colIndex}`;
      const newSelectedCells = new Set(selectedCells);

      if (newSelectedCells.has(cellKey)) {
        // 이미 선택된 셀이면 해제
        newSelectedCells.delete(cellKey);
      } else {
        // 선택된 셀에 추가
        newSelectedCells.add(cellKey);
      }

      setSelectedCells(newSelectedCells);
      setSelectedRange(null); // 개별 셀 선택 시 범위 선택 초기화
      setSelectedCell({ row: rowIndex, col: colIndex }); // 현재 클릭한 셀을 active cell로
      setEditingCell(null);
    } else {
      // 일반 클릭 - 단일 셀 선택 (모든 선택 초기화)
      setSelectedRange(null);
      setSelectedCells(new Set());
      const colKey = columns[colIndex].key;
      const cellValue = getCellValue(rows[rowIndex], colKey);

      // 이미 편집 중인 셀이면 포커스만 유지
      if (editingCell?.row === rowIndex && editingCell?.col === colIndex) {
        return;
      }

      setSelectedCell({ row: rowIndex, col: colIndex });
      setEditValue(cellValue);
      setEditingCell({ row: rowIndex, col: colIndex });

      // 자동완성 표시 (자동완성 필드인 경우, 드래그 중이 아닐 때만)
      // 약간의 지연을 주어 DOM 업데이트 후 표시
      if (!isSelecting) {
        setTimeout(() => {
          showAutocomplete(rowIndex, colIndex, cellValue);
        }, 10);
      }

      // 입력창 포커스 (requestAnimationFrame 사용하여 부드럽게)
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (inputRef.current) {
            inputRef.current.focus({ preventScroll: true });
            inputRef.current.select();
          } else if (selectRef.current) {
            selectRef.current.focus({ preventScroll: true });
          }
        });
      });
    }
  };

  // 마우스 드래그로 범위 선택 (실제 드래그가 발생했을 때만 범위 선택)
  const handleMouseDown = (
    rowIndex: number,
    colIndex: number,
    e: React.MouseEvent
  ) => {
    // colIndex는 columns 배열의 인덱스이므로, showCheckboxes가 있어도 columns 배열 기준으로 사용
    if (colIndex >= columns.length || columns[colIndex].key === "save") return;
    if (e.button !== 0) return; // 좌클릭만

    // 드래그 시작 위치 저장 (columns 배열 기준 인덱스)
    setDragStartPos({ row: rowIndex, col: colIndex });
    // setIsSelecting은 실제로 마우스가 움직일 때만 true로 설정 (handleMouseMove에서)
    // 클릭만 했을 때는 편집 모드로 진입하도록 함
  };

  const handleMouseMove = (rowIndex: number, colIndex: number) => {
    // colIndex는 columns 배열의 인덱스이므로, showCheckboxes가 있어도 columns 배열 기준으로 사용
    if (
      !dragStartPos ||
      colIndex >= columns.length ||
      columns[colIndex].key === "save"
    )
      return;

    // 실제로 드래그가 발생했을 때만 범위 선택 활성화
    const hasDragged =
      dragStartPos.row !== rowIndex || dragStartPos.col !== colIndex;

    if (hasDragged) {
      // 실제 드래그가 발생했으므로 isSelecting 활성화
      if (!isSelecting) {
        setIsSelecting(true);
      }

      // 실제 드래그가 발생했으므로 범위 선택 (정확히 드래그한 시작과 끝 위치만)
      // 여러 열과 여러 행 모두 선택 가능하도록 수정
      const startRow = Math.min(dragStartPos.row, rowIndex);
      const startCol = Math.min(dragStartPos.col, colIndex);
      const endRow = Math.max(dragStartPos.row, rowIndex);
      const endCol = Math.max(dragStartPos.col, colIndex);

      setSelectedRange({
        startRow,
        startCol,
        endRow,
        endCol,
      });
      setSelectedCells(new Set()); // 드래그 선택 시 개별 셀 선택 초기화
      setSelectedCell({ row: dragStartPos.row, col: dragStartPos.col });
      setEditingCell(null);
    }
  };

  const handleMouseUp = () => {
    // 드래그가 실제로 발생하지 않았으면 범위 선택 초기화
    if (dragStartPos && isSelecting) {
      const wasDragging = selectedRange !== null;
      if (!wasDragging) {
        // 단순 클릭이었으므로 범위 선택 명확히 초기화
        setSelectedRange(null);
        setSelectedCells(new Set());
      }
    }
    setIsSelecting(false);
    setDragStartPos(null);
  };

  // 편집 시작
  const startEditing = (rowIndex: number, colIndex: number) => {
    if (columns[colIndex].key === "save") return;
    if (columns[colIndex].key === "teamLeader") return; // teamLeader는 편집 불가
    // 등록일자는 마스터 어드민만 편집 가능
    if (columns[colIndex].key === "registrationDate" && userPermission !== "master_admin") return;
    setEditingCell({ row: rowIndex, col: colIndex });
    const colKey = columns[colIndex].key;
    const cellValue = getCellValue(rows[rowIndex], colKey);
    setEditValue(cellValue);
    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.select();
      } else if (selectRef.current) {
        selectRef.current.focus();
      }
    }, 0);
  };

  // 편집 완료
  const finishEditing = () => {
    if (editingCell) {
      const colKey = columns[editingCell.col].key;
      // editValue가 있으면 저장 (빈 문자열도 저장)
      if (editValue !== undefined && editValue !== null) {
        setCellValue(editingCell.row, colKey, editValue);
      }
      // 편집 모드 해제
      setEditingCell(null);
    }
  };

  // 키보드 이벤트 처리
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!selectedCell) return;

      const { row, col } = selectedCell;
      const colKey = columns[col].key;

      if (colKey === "save") return;

      // 편집 중이면 input에서 처리하도록 함
      if (editingCell && editingCell.row === row && editingCell.col === col) {
        return;
      }

      // 엑셀처럼 직접 타이핑하면 편집 시작
      if (
        e.key.length === 1 &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        e.key !== "Enter" &&
        e.key !== "Tab"
      ) {
        e.preventDefault();
        setEditingCell({ row, col });
        setEditValue(e.key);
        setTimeout(() => {
          inputRef.current?.focus();
          inputRef.current?.select();
        }, 0);
        return;
      }

      // 화살표 키로 셀 이동 - 바로 편집 모드로
      if (e.key === "ArrowUp") {
        e.preventDefault();
        finishEditing();
        if (row > 0) {
          const newRow = row - 1;
          setSelectedCell({ row: newRow, col });
          const colKey = columns[col].key;
          const cellValue = getCellValue(rows[newRow], colKey);
          setEditValue(cellValue);
          setEditingCell({ row: newRow, col });
          // 자동완성 표시 (약간의 지연)
          setTimeout(() => {
            showAutocomplete(newRow, col, cellValue);
          }, 10);
          setTimeout(() => {
            inputRef.current?.focus();
            inputRef.current?.select();
          }, 0);
        }
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        finishEditing();
        if (row < rows.length - 1) {
          const newRow = row + 1;
          setSelectedCell({ row: newRow, col });
          const colKey = columns[col].key;
          const cellValue = getCellValue(rows[newRow], colKey);
          setEditValue(cellValue);
          setEditingCell({ row: newRow, col });
          // 자동완성 표시 (약간의 지연)
          setTimeout(() => {
            showAutocomplete(newRow, col, cellValue);
          }, 10);
          setTimeout(() => {
            inputRef.current?.focus();
            inputRef.current?.select();
          }, 0);
        }
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        finishEditing();
        if (col > 0) {
          const newCol = col - 1;
          setSelectedCell({ row, col: newCol });
          const colKey = columns[newCol].key;
          const cellValue = getCellValue(rows[row], colKey);
          setEditValue(cellValue);
          setEditingCell({ row, col: newCol });
          // 자동완성 표시 (약간의 지연)
          setTimeout(() => {
            showAutocomplete(row, newCol, cellValue);
          }, 10);
          setTimeout(() => {
            inputRef.current?.focus();
            inputRef.current?.select();
          }, 0);
        }
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        finishEditing();
        if (col < columns.length - 2) {
          // save 제외
          const newCol = col + 1;
          setSelectedCell({ row, col: newCol });
          const colKey = columns[newCol].key;
          const cellValue = getCellValue(rows[row], colKey);
          setEditValue(cellValue);
          setEditingCell({ row, col: newCol });
          // 자동완성 표시 (약간의 지연)
          setTimeout(() => {
            showAutocomplete(row, newCol, cellValue);
          }, 10);
          setTimeout(() => {
            inputRef.current?.focus();
            inputRef.current?.select();
          }, 0);
        }
      }
      // Tab/Enter로 다음 셀로 이동
      else if (e.key === "Tab" || e.key === "Enter") {
        e.preventDefault();
        finishEditing();
        if (e.shiftKey) {
          // Shift+Tab: 이전 셀
          if (col > 0) {
            setSelectedCell({ row, col: col - 1 });
          } else if (row > 0) {
            setSelectedCell({ row: row - 1, col: columns.length - 2 });
          }
        } else {
          // 다음 셀
          if (col < columns.length - 2) {
            setSelectedCell({ row, col: col + 1 });
          } else if (row < rows.length - 1) {
            setSelectedCell({ row: row + 1, col: 0 });
          }
        }
      }
      // Escape로 편집 취소
      else if (e.key === "Escape") {
        e.preventDefault();
        setEditingCell(null);
        setEditValue("");
      }
      // F2로 편집 시작
      else if (e.key === "F2") {
        e.preventDefault();
        startEditing(row, col);
      }
      // Delete/Backspace로 값 삭제 또는 선택된 행 삭제
      else if (e.key === "Delete" || (e.key === "Backspace" && !e.ctrlKey)) {
        // 편집 중이면 기본 동작 허용 (입력 필드 내 삭제)
        if (editingCell) {
          return;
        }

        e.preventDefault();

        // 선택된 행이 있으면 행 삭제
        if (showCheckboxes && selectedRows.size > 0 && onDeleteRows) {
          if (
            confirm(`선택된 ${selectedRows.size}개의 행을 삭제하시겠습니까?`)
          ) {
            onDeleteRows(Array.from(selectedRows));
            setSelectedRows(new Set());
            setSelectedCell(null);
            setEditingCell(null);
          }
          return;
        }

        // 선택된 범위가 있으면 범위 내 모든 셀 삭제
        if (selectedRange) {
          const updatedRows = [...rows];
          for (let r = selectedRange.startRow; r <= selectedRange.endRow; r++) {
            if (r >= updatedRows.length) break;
            const row = { ...updatedRows[r] };
            for (
              let c = selectedRange.startCol;
              c <= selectedRange.endCol;
              c++
            ) {
              if (c >= columns.length) break;
              const colKey = columns[c].key;
              if (colKey === "save") continue;
              // 셀 값 삭제
              if (colKey === "subjectCount") {
                row.subjectTheoryCount = 0;
                row.subjectFaceToFaceCount = 0;
                row.subjectPracticeCount = 0;
              } else if (colKey === "paymentAmount") {
                row.paymentAmount = 0;
              } else {
                (row as any)[colKey] = "";
              }
            }
            updatedRows[r] = row;
          }
          setRows(updatedRows);
          return;
        }

        // 비연속 개별 셀 선택이 있으면 모두 삭제
        if (selectedCells.size > 0) {
          const updatedRows = [...rows];
          selectedCells.forEach((cellKey) => {
            const [rowIdx, colIdx] = cellKey.split(",").map(Number);
            if (rowIdx >= updatedRows.length || colIdx >= columns.length)
              return;
            const row = { ...updatedRows[rowIdx] };
            const colKey = columns[colIdx].key;
            if (colKey === "save") return;
            // 셀 값 삭제
            if (colKey === "subjectCount") {
              row.subjectTheoryCount = 0;
              row.subjectFaceToFaceCount = 0;
              row.subjectPracticeCount = 0;
            } else if (colKey === "paymentAmount") {
              row.paymentAmount = 0;
            } else {
              (row as any)[colKey] = "";
            }
            updatedRows[rowIdx] = row;
          });
          setRows(updatedRows);
          setSelectedCells(new Set()); // 선택 해제
          return;
        }

        // 선택된 범위나 개별 셀이 없으면 현재 선택된 셀만 삭제
        setCellValue(row, colKey, "");
      }
    },
    [
      selectedCell,
      editingCell,
      rows,
      editValue,
      columns,
      finishEditing,
      startEditing,
      setCellValue,
      selectedRange,
      selectedCells,
      setRows,
      showCheckboxes,
      selectedRows,
      onDeleteRows,
    ]
  );

  // 선택된 범위가 셀에 포함되는지 확인
  const isCellInRange = (rowIndex: number, colIndex: number) => {
    // 비연속 개별 셀 선택 확인
    const cellKey = `${rowIndex},${colIndex}`;
    if (selectedCells.has(cellKey)) {
      // active cell이 아닌 경우에만 true 반환 (active cell은 isActiveCell로 처리)
      const isActive =
        selectedCell?.row === rowIndex && selectedCell?.col === colIndex;
      const isEditing =
        editingCell?.row === rowIndex && editingCell?.col === colIndex;
      return !isActive && !isEditing;
    }

    // 연속 범위 선택 확인
    if (!selectedRange) return false;

    // active cell은 범위에서 제외 (별도로 처리)
    const isActive =
      selectedCell?.row === rowIndex && selectedCell?.col === colIndex;
    const isEditing =
      editingCell?.row === rowIndex && editingCell?.col === colIndex;
    if (isActive || isEditing) return false;

    // 여러 열과 여러 행 모두 선택 가능하도록 수정
    const inRange =
      rowIndex >= selectedRange.startRow &&
      rowIndex <= selectedRange.endRow &&
      colIndex >= selectedRange.startCol &&
      colIndex <= selectedRange.endCol;

    return inRange;
  };

  // 복사-붙여넣기 (전역 이벤트 - 편집 중이 아닐 때만)
  useEffect(() => {
    const handleCopy = (e: ClipboardEvent) => {
      // 편집 중이면 복사하지 않음 (input의 기본 복사 동작 사용)
      if (editingCell) return;

      if (!selectedCell && !selectedRange && selectedCells.size === 0) return;

      // 단일 셀 선택이 우선 (범위 선택이 있어도 단일 셀만 선택된 경우 단일 셀만 복사)
      if (
        selectedCell &&
        (!selectedRange ||
          (selectedRange.startRow === selectedRange.endRow &&
            selectedRange.startCol === selectedRange.endCol &&
            selectedRange.startRow === selectedCell.row &&
            selectedRange.startCol === selectedCell.col))
      ) {
        // 단일 셀 복사
        const colKey = columns[selectedCell.col].key;
        if (colKey === "save") return;
        const cellValue = getCellValue(rows[selectedCell.row], colKey);
        e.clipboardData?.setData("text/plain", cellValue);
        setCopiedCells([[cellValue]]);
        e.preventDefault();
        return;
      }

      // 비연속 개별 셀 선택된 경우 (엑셀 방식)
      if (selectedCells.size > 0) {
        const cells: string[][] = [];
        const sortedCells = Array.from(selectedCells)
          .map((key) => {
            const [row, col] = key.split(",").map(Number);
            return { row, col };
          })
          .sort((a, b) => {
            if (a.row !== b.row) return a.row - b.row;
            return a.col - b.col;
          });

        let currentRow = -1;
        sortedCells.forEach(({ row, col }) => {
          const colKey = columns[col]?.key;
          if (colKey && colKey !== "save" && row < rows.length) {
            const cellValue = getCellValue(rows[row], colKey);
            const rowIndex = row - sortedCells[0].row;
            if (row !== currentRow) {
              currentRow = row;
              if (!cells[rowIndex]) {
                cells[rowIndex] = [];
              }
            }
            // 같은 행 내에서 컬럼 위치 맞추기
            while (
              cells[rowIndex].length <
              col - sortedCells.find((c) => c.row === row)!.col
            ) {
              cells[rowIndex].push("");
            }
            cells[rowIndex].push(cellValue);
          }
        });
        const text = cells.map((row) => row.join("\t")).join("\n");
        e.clipboardData?.setData("text/plain", text);
        setCopiedCells(cells);
        e.preventDefault();
      }
      // 범위 선택이 있으면 범위 복사 (정확히 선택된 범위만 복사)
      else if (selectedRange) {
        // 선택된 컬럼 범위 확인 및 디버깅
        const selectedCols: string[] = [];
        for (
          let col = selectedRange.startCol;
          col <= selectedRange.endCol;
          col++
        ) {
          selectedCols.push(columns[col]?.label || `col${col}`);
        }
        const copyData: string[][] = [];
        // 선택된 범위 내의 행과 열만 정확히 복사
        for (
          let row = selectedRange.startRow;
          row <= selectedRange.endRow;
          row++
        ) {
          const rowData: string[] = [];
          // 선택된 컬럼 범위만 정확히 복사 (다른 컬럼 포함 안 함)
          for (
            let col = selectedRange.startCol;
            col <= selectedRange.endCol;
            col++
          ) {
            const colKey = columns[col]?.key;
            if (colKey && colKey !== "save" && row < rows.length) {
              rowData.push(getCellValue(rows[row], colKey));
            } else {
              rowData.push("");
            }
          }
          copyData.push(rowData);
        }

        // 탭과 줄바꿈으로 구분된 텍스트로 변환
        const textData = copyData.map((row) => row.join("\t")).join("\n");
        e.clipboardData?.setData("text/plain", textData);
        setCopiedCells(copyData);
        e.preventDefault();
      } else if (selectedCell) {
        // 단일 셀 복사
        const colKey = columns[selectedCell.col].key;
        if (colKey === "save") return;
        const cellValue = getCellValue(rows[selectedCell.row], colKey);
        e.clipboardData?.setData("text/plain", cellValue);
        setCopiedCells([[cellValue]]);
      }
    };

    const handlePaste = (e: ClipboardEvent) => {
      // 편집 중이 아닐 때만 전역 붙여넣기 처리 (편집 중에는 input의 onPaste가 처리)
      if (selectedCell && !editingCell) {
        const target = e.target as HTMLElement;
        // input 요소가 아닐 때만 처리
        if (target.tagName !== "INPUT" && target.tagName !== "TEXTAREA") {
          e.preventDefault();
          e.stopPropagation();

          const pasteData = e.clipboardData?.getData("text/plain");
          if (!pasteData || !pasteData.trim()) return;

          const lines = pasteData.split(/\r?\n/);
          const pasteRows: string[][] = [];

          for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed) {
              pasteRows.push(line.split("\t"));
            }
          }

          if (pasteRows.length === 0) return;

          const updatedRows = [...rows];
          let lastTargetRow = selectedCell.row;
          let lastTargetCol = selectedCell.col;

          pasteRows.forEach((pasteRow, rowOffset) => {
            pasteRow.forEach((cell, colOffset) => {
              const targetRow = selectedCell.row + rowOffset;
              const targetCol = selectedCell.col + colOffset;

              if (targetRow < rows.length && targetCol < columns.length) {
                const targetColKey = columns[targetCol]?.key;
                if (targetColKey && targetColKey !== "save") {
                  const cellValue = cell.trim();
                  const row = { ...updatedRows[targetRow] };

                  if (targetColKey === "subjectCount") {
                    const numValue = parseInt(cellValue) || 0;
                    row.subjectTheoryCount = numValue;
                    row.subjectFaceToFaceCount = 0;
                    row.subjectPracticeCount = 0;
                  } else if (targetColKey === "paymentAmount") {
                    const numValue =
                      parseInt(cellValue.replace(/[^0-9]/g, "")) || 0;
                    row.paymentAmount = numValue;
                  } else if (targetColKey === "contact") {
                    row.contact = formatPhone(cellValue);
                  } else if (targetColKey === "practiceScheduledDate") {
                    row[targetColKey] = formatPracticeDate(cellValue);
                  } else if (
                    targetColKey === "paymentDate" ||
                    targetColKey === "classStartDate"
                  ) {
                    row[targetColKey] = formatDate(cellValue);
                  } else {
                    (row as any)[targetColKey] = cellValue;
                  }

                  updatedRows[targetRow] = row;
                  lastTargetRow = targetRow;
                  lastTargetCol = targetCol;
                }
              }
            });
          });

          setRows(updatedRows);

          // 마지막 붙여넣기 셀로 포커스 이동
          setTimeout(() => {
            setSelectedCell({ row: lastTargetRow, col: lastTargetCol });
            const targetColKey = columns[lastTargetCol]?.key;
            if (targetColKey && targetColKey !== "save") {
              setEditingCell({ row: lastTargetRow, col: lastTargetCol });
              const nextValue = getCellValue(
                updatedRows[lastTargetRow],
                targetColKey
              );
              setEditValue(nextValue);
              setTimeout(() => {
                if (inputRef.current) {
                  inputRef.current.focus();
                  inputRef.current.select();
                }
              }, 10);
            }
          }, 10);
        }
      }
    };

    document.addEventListener("copy", handleCopy, true);
    document.addEventListener("paste", handlePaste, true);

    return () => {
      document.removeEventListener("copy", handleCopy, true);
      document.removeEventListener("paste", handlePaste, true);
    };
  }, [
    selectedCell,
    selectedRange,
    editingCell,
    rows,
    columns,
    setRows,
    getCellValue,
  ]);

  // 전역 키보드 이벤트 (편집 중이 아닐 때만)
  useEffect(() => {
    if (!editingCell) {
      const handleGlobalKeyDown = (e: KeyboardEvent) => {
        handleKeyDown(e);
      };
      document.addEventListener("keydown", handleGlobalKeyDown);
      return () => {
        document.removeEventListener("keydown", handleGlobalKeyDown);
      };
    }
  }, [editingCell, handleKeyDown]);

  // 첫 번째 셀 자동 선택 및 편집 모드 진입
  useEffect(() => {
    if (!selectedCell && rows.length > 0 && columns.length > 0) {
      const firstRow = 0;
      const firstCol = 0;
      setSelectedCell({ row: firstRow, col: firstCol });
      const colKey = columns[firstCol].key;
      if (colKey !== "save") {
        const cellValue = getCellValue(rows[firstRow], colKey);
        setEditValue(cellValue);
        setEditingCell({ row: firstRow, col: firstCol });
        // 자동완성 표시 (과정분류 필드인 경우)
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            showAutocomplete(firstRow, firstCol, cellValue);
            // 입력창 포커스
            setTimeout(() => {
              if (inputRef.current) {
                inputRef.current.focus();
                inputRef.current.select();
              }
            }, 50);
          });
        });
      }
    }
  }, [rows.length]);

  // 전역 마우스 이벤트로 드래그 선택 처리
  useEffect(() => {
    const handleGlobalMouseMove = (e: MouseEvent) => {
      if (!isSelecting) return;

      const target = e.target as HTMLElement;
      const cell = target.closest("td");
      if (!cell) return;

      const tr = cell.closest("tr");
      if (!tr || !tableRef.current) return;

      const rowIndex = Array.from(tr.parentElement?.children || []).indexOf(tr);
      const colIndex = Array.from(tr.children).indexOf(cell);

      // 붙여넣기 시 범위 확장은 하지 않음 (원래 선택된 범위 유지)
      // if (rowIndex >= 0 && colIndex >= 0 && selectedRange) {
      //   setSelectedRange({
      //     startRow: Math.min(selectedRange.startRow, rowIndex),
      //     startCol: Math.min(selectedRange.startCol, colIndex),
      //     endRow: Math.max(selectedRange.endRow, rowIndex),
      //     endCol: Math.max(selectedRange.endCol, colIndex),
      //   });
      //   setSelectedCell({ row: rowIndex, col: colIndex });
      // }
    };

    const handleGlobalMouseUp = () => {
      setIsSelecting(false);
    };

    if (isSelecting) {
      document.addEventListener("mousemove", handleGlobalMouseMove);
      document.addEventListener("mouseup", handleGlobalMouseUp);

      return () => {
        document.removeEventListener("mousemove", handleGlobalMouseMove);
        document.removeEventListener("mouseup", handleGlobalMouseUp);
      };
    }
  }, [isSelecting, selectedRange]);

  // 선택된 행 삭제
  const handleDeleteSelectedRows = () => {
    if (!onDeleteRows || selectedRows.size === 0) return;
    if (!confirm(`선택된 ${selectedRows.size}개의 행을 삭제하시겠습니까?`))
      return;

    onDeleteRows(Array.from(selectedRows));
    setSelectedRows(new Set());
    // 선택된 셀 초기화
    setSelectedCell(null);
    setEditingCell(null);
  };

  return (
    <div className="w-full">
      {showCheckboxes && selectedRows.size > 0 && (
        <div className="mb-2 flex items-center gap-2">
          <button
            onClick={handleDeleteSelectedRows}
            className="px-3 py-1 bg-red-600 text-white rounded text-sm hover:bg-red-700 transition-colors"
          >
            선택된 {selectedRows.size}개 행 삭제
          </button>
        </div>
      )}
      <div className="w-full overflow-auto">
        <table
          ref={tableRef}
          className="w-full text-sm"
          style={{
            tableLayout: "fixed",
            borderCollapse: "separate",
            borderSpacing: 0,
          }}
        >
          <thead>
            <tr className="bg-gray-100 dark:bg-gray-700">
              {showCheckboxes && (
                <th
                  className="border border-gray-300 dark:border-gray-600 px-2 py-3 text-center font-semibold text-gray-700 dark:text-gray-200"
                  style={{ width: 60 }}
                >
                  번호
                </th>
              )}
              {columns.map((col, colIndex) => (
                <th
                  key={col.key}
                  className="border border-gray-300 dark:border-gray-600 px-2 py-3 text-left font-semibold text-gray-700 dark:text-gray-200"
                  style={{ width: col.width }}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr
                key={rowIndex}
                className={`hover:bg-gray-50 dark:hover:bg-gray-700/50 ${
                  selectedRows.has(rowIndex)
                    ? "bg-blue-50 dark:bg-blue-900/20"
                    : ""
                }`}
              >
                {showCheckboxes && (
                  <td
                    className="p-2 text-center cursor-pointer"
                    style={{
                      borderLeft: "1px solid #d1d5db",
                      borderRight: "1px solid #d1d5db",
                      backgroundColor: selectedRows.has(rowIndex)
                        ? "rgba(59, 130, 246, 0.2)"
                        : "transparent",
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      const newSelected = new Set(selectedRows);
                      if (selectedRows.has(rowIndex)) {
                        newSelected.delete(rowIndex);
                      } else {
                        newSelected.add(rowIndex);
                      }
                      setSelectedRows(newSelected);
                    }}
                  >
                    <span className="text-xs text-gray-700 dark:text-gray-300 font-medium">
                      {rowIndex + 1}
                    </span>
                  </td>
                )}
                {columns.map((col, colIndex) => {
                  const isSelected =
                    selectedCell?.row === rowIndex &&
                    selectedCell?.col === colIndex;
                  const isInRange = isCellInRange(rowIndex, colIndex);
                  const isEditing =
                    editingCell?.row === rowIndex &&
                    editingCell?.col === colIndex;
                  // 편집 중일 때도 선택된 셀로 간주하여 테두리 색상 통일
                  const isActiveCell = isSelected || isEditing;
                  // 비연속 개별 셀 선택 여부 (active cell이 아닌 선택된 셀)
                  const cellKey = `${rowIndex},${colIndex}`;
                  const isMultiSelected =
                    selectedCells.has(cellKey) && !isActiveCell;
                  const cellValue =
                    col.key === "save" ? "" : getCellValue(row, col.key);

                  // 범위 선택 시 테두리 스타일 결정 (범위 내부인지 확인 필수)
                  const isRangeTop =
                    selectedRange &&
                    isInRange &&
                    rowIndex === selectedRange.startRow;
                  const isRangeBottom =
                    selectedRange &&
                    isInRange &&
                    rowIndex === selectedRange.endRow;
                  const isRangeLeft =
                    selectedRange &&
                    isInRange &&
                    colIndex === selectedRange.startCol;
                  const isRangeRight =
                    selectedRange &&
                    isInRange &&
                    colIndex === selectedRange.endCol;

                  return (
                    <td
                      key={col.key}
                      className={`p-0 ${
                        isActiveCell
                          ? "bg-blue-300 dark:bg-blue-700/70"
                          : isMultiSelected
                          ? "bg-blue-200 dark:bg-blue-800/40"
                          : isInRange
                          ? "bg-blue-200 dark:bg-blue-900/30"
                          : "bg-transparent"
                      }`}
                      style={{
                        width: col.width,
                        position: "relative",
                        borderTopWidth: "1px",
                        borderBottomWidth: "1px",
                        borderLeftWidth: "1px",
                        borderRightWidth: "1px",
                        ...(isActiveCell
                          ? {
                              // 활성 셀 (선택/편집 중): 상하좌우 모두 동일한 진한 파란색 테두리
                              borderTopColor: "#2563eb",
                              borderBottomColor: "#2563eb",
                              borderLeftColor: "#2563eb",
                              borderRightColor: "#2563eb",
                              zIndex: 1,
                            }
                          : isMultiSelected
                          ? {
                              // 비연속 개별 선택된 셀: 중간 톤의 파란색 테두리
                              borderTopColor: "#60a5fa",
                              borderBottomColor: "#60a5fa",
                              borderLeftColor: "#60a5fa",
                              borderRightColor: "#60a5fa",
                            }
                          : isInRange
                          ? {
                              // 연속 범위 내부 셀: 경계는 진한 파란색, 내부는 중간 톤
                              borderTopColor: isRangeTop
                                ? "#3b82f6"
                                : "#93c5fd",
                              borderBottomColor: isRangeBottom
                                ? "#3b82f6"
                                : "#93c5fd",
                              borderLeftColor: isRangeLeft
                                ? "#3b82f6"
                                : "#93c5fd",
                              borderRightColor: isRangeRight
                                ? "#3b82f6"
                                : "#93c5fd",
                            }
                          : {
                              // 선택 범위가 아닌 셀: 파란색 절대 사용 안 함, 회색만
                              borderTopColor: "#d1d5db",
                              borderBottomColor: "#d1d5db",
                              borderLeftColor: "#d1d5db",
                              borderRightColor: "#d1d5db",
                            }),
                        borderStyle: "solid",
                      }}
                      onClick={(e) => handleCellClick(rowIndex, colIndex, e)}
                      onMouseDown={(e) =>
                        handleMouseDown(rowIndex, colIndex, e)
                      }
                      onMouseMove={() => handleMouseMove(rowIndex, colIndex)}
                      onMouseUp={handleMouseUp}
                    >
                      {col.key === "specialNote" ? (
                        <select
                          ref={isEditing ? selectRef : null}
                          value={
                            isEditing ? editValue || "-" : cellValue || "-"
                          }
                          onChange={(e) => {
                            const value = e.target.value;
                            setEditValue(value);
                            setCellValue(rowIndex, col.key, value);
                            setEditingCell(null);
                          }}
                          onFocus={() => {
                            if (
                              !isEditing ||
                              (editingCell?.row === rowIndex &&
                                editingCell?.col === colIndex)
                            ) {
                              setSelectedCell({ row: rowIndex, col: colIndex });
                              const cellValue = getCellValue(row, col.key);
                              setEditValue(cellValue);
                              setEditingCell({ row: rowIndex, col: colIndex });
                            }
                          }}
                          onBlur={() => {
                            if (isEditing && editingCell) {
                              const currentValue = editValue || "-";
                              setCellValue(
                                editingCell.row,
                                col.key,
                                currentValue
                              );
                              setEditValue(currentValue);
                              setEditingCell(null);
                            }
                          }}
                          className="w-full h-full px-2 py-2 border-0 outline-none bg-transparent text-gray-900 dark:text-gray-300 text-sm focus:bg-transparent dark:focus:bg-transparent focus:ring-0 focus:outline-none"
                          style={{ cursor: "pointer" }}
                        >
                          {specialNoteOptions.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          ref={isEditing ? inputRef : null}
                          type="text"
                          readOnly={col.key === "teamLeader"}
                          disabled={col.key === "teamLeader"}
                          placeholder={
                            isActiveCell
                              ? col.key === "courseType"
                                ? "학점은행제"
                                : col.key === "course"
                                ? "사회복지사2급"
                                : col.key === "institution"
                                ? "서사평"
                                : col.key === "classStartDate"
                                ? "2025-01-01"
                                : col.key === "studentId"
                                ? "학생ID 입력"
                                : col.key === "customerName"
                                ? "고객명 입력"
                                : col.key === "contact"
                                ? "010-1234-5678"
                                : col.key === "education"
                                ? "고등학교 졸업"
                                : col.key === "region"
                                ? "서울"
                                : col.key === "subRegion"
                                ? "강남구"
                                : col.key === "practiceScheduledDate"
                                ? "25년도 1학기 03월"
                                : col.key === "paymentDate"
                                ? "2025-01-01"
                                : col.key === "registrationDate"
                                ? "2025년 1월 1일"
                                : col.key === "paymentAmount"
                                ? "금액 입력"
                                : col.key === "subjectCount"
                                ? "0"
                                : col.key === "notes"
                                ? "기재사항 입력"
                                : col.key === "manager"
                                ? "담당자 이름 입력"
                                : col.key === "teamLeader"
                                ? "자동 입력"
                                : ""
                              : ""
                          }
                          style={{
                            scrollMargin: 0,
                            ...(col.key === "teamLeader"
                              ? {
                                  backgroundColor: "#f3f4f6",
                                  cursor: "not-allowed",
                                }
                              : {}),
                          }}
                          value={
                            isEditing
                              ? col.key === "paymentAmount" && editValue
                                ? editValue.replace(/[^0-9]/g, "")
                                  ? parseInt(
                                      editValue.replace(/[^0-9]/g, "")
                                    ).toLocaleString()
                                  : ""
                                : editValue
                              : col.key === "paymentAmount" && cellValue
                              ? `${parseInt(cellValue).toLocaleString()}`
                              : cellValue || ""
                          }
                          onChange={(e) => {
                            let value = e.target.value;

                            // 자동완성 필터링 (드래그 중이 아닐 때만)
                            if (!isSelecting) {
                              if (col.key === "courseType") {
                                setAutocompleteFilter(value);
                                // 타이머 취소 (입력 중에는 드롭다운 유지)
                                if (autocompleteTimeoutRef.current) {
                                  clearTimeout(autocompleteTimeoutRef.current);
                                  autocompleteTimeoutRef.current = null;
                                }
                                if (value) {
                                  const filtered = courseTypes.filter((opt) =>
                                    opt.includes(value)
                                  );
                                  setAutocompleteOptions(filtered);
                                  setAutocompleteVisible({
                                    row: rowIndex,
                                    col: colIndex,
                                  });
                                } else {
                                  setAutocompleteOptions(courseTypes);
                                  setAutocompleteVisible({
                                    row: rowIndex,
                                    col: colIndex,
                                  });
                                }
                              } else if (col.key === "course") {
                                setAutocompleteFilter(value);
                                // 타이머 취소 (입력 중에는 드롭다운 유지)
                                if (autocompleteTimeoutRef.current) {
                                  clearTimeout(autocompleteTimeoutRef.current);
                                  autocompleteTimeoutRef.current = null;
                                }
                                if (value) {
                                  const filtered = courses.filter((opt) =>
                                    opt.includes(value)
                                  );
                                  setAutocompleteOptions(filtered);
                                  setAutocompleteVisible({
                                    row: rowIndex,
                                    col: colIndex,
                                  });
                                } else {
                                  setAutocompleteOptions(courses);
                                  setAutocompleteVisible({
                                    row: rowIndex,
                                    col: colIndex,
                                  });
                                }
                              } else if (col.key === "institution") {
                                setAutocompleteFilter(value);
                                // 타이머 취소 (입력 중에는 드롭다운 유지)
                                if (autocompleteTimeoutRef.current) {
                                  clearTimeout(autocompleteTimeoutRef.current);
                                  autocompleteTimeoutRef.current = null;
                                }
                                if (value) {
                                  const filtered = allowedInstitutions.filter(
                                    (opt) => opt.includes(value)
                                  );
                                  setAutocompleteOptions(filtered);
                                  setAutocompleteVisible({
                                    row: rowIndex,
                                    col: colIndex,
                                  });
                                } else {
                                  setAutocompleteOptions(allowedInstitutions);
                                  setAutocompleteVisible({
                                    row: rowIndex,
                                    col: colIndex,
                                  });
                                }
                              } else if (col.key === "education") {
                                setAutocompleteFilter(value);
                                // 타이머 취소 (입력 중에는 드롭다운 유지)
                                if (autocompleteTimeoutRef.current) {
                                  clearTimeout(autocompleteTimeoutRef.current);
                                  autocompleteTimeoutRef.current = null;
                                }
                                if (value) {
                                  const filtered = educationOptions.filter(
                                    (opt) => opt.includes(value)
                                  );
                                  setAutocompleteOptions(filtered);
                                  setAutocompleteVisible({
                                    row: rowIndex,
                                    col: colIndex,
                                  });
                                } else {
                                  setAutocompleteOptions(educationOptions);
                                  setAutocompleteVisible({
                                    row: rowIndex,
                                    col: colIndex,
                                  });
                                }
                              } else if (col.key === "region") {
                                setAutocompleteFilter(value);
                                // 타이머 취소 (입력 중에는 드롭다운 유지)
                                if (autocompleteTimeoutRef.current) {
                                  clearTimeout(autocompleteTimeoutRef.current);
                                  autocompleteTimeoutRef.current = null;
                                }
                                if (value) {
                                  const filtered = regionOptions.filter((opt) =>
                                    opt.includes(value)
                                  );
                                  setAutocompleteOptions(filtered);
                                  setAutocompleteVisible({
                                    row: rowIndex,
                                    col: colIndex,
                                  });
                                } else {
                                  setAutocompleteOptions(regionOptions);
                                  setAutocompleteVisible({
                                    row: rowIndex,
                                    col: colIndex,
                                  });
                                }
                              } else if (col.key === "subRegion") {
                                setAutocompleteFilter(value);
                                // 타이머 취소 (입력 중에는 드롭다운 유지)
                                if (autocompleteTimeoutRef.current) {
                                  clearTimeout(autocompleteTimeoutRef.current);
                                  autocompleteTimeoutRef.current = null;
                                }
                                if (value) {
                                  const filtered = subRegionOptions.filter(
                                    (opt) => opt.includes(value)
                                  );
                                  setAutocompleteOptions(filtered);
                                  setAutocompleteVisible({
                                    row: rowIndex,
                                    col: colIndex,
                                  });
                                } else {
                                  setAutocompleteOptions(subRegionOptions);
                                  setAutocompleteVisible({
                                    row: rowIndex,
                                    col: colIndex,
                                  });
                                }
                              } else {
                                setAutocompleteVisible(null);
                              }
                            } else {
                              // 드래그 중이면 자동완성 숨김
                              setAutocompleteVisible(null);
                            }

                            // 실습예정일 필드 처리 (25년도 n학기 n월 형식)
                            if (col.key === "practiceScheduledDate") {
                              // 숫자만 추출
                              const numbers = value.replace(/[^0-9]/g, "");
                              // 숫자가 없으면 빈 문자열 반환 (삭제 가능하도록)
                              if (numbers.length === 0) {
                                value = "";
                              } else if (numbers.length <= 2) {
                                value = numbers;
                              } else if (numbers.length <= 3) {
                                value = `${numbers.slice(
                                  0,
                                  2
                                )}년도 ${numbers.slice(2)}학기`;
                              } else {
                                value = `${numbers.slice(
                                  0,
                                  2
                                )}년도 ${numbers.slice(
                                  2,
                                  3
                                )}학기 ${numbers.slice(3, 5)}월`;
                              }
                            }
                            // 날짜 필드 처리 (paymentDate, classStartDate)
                            else if (
                              col.key === "paymentDate" ||
                              col.key === "classStartDate"
                            ) {
                              // 숫자만 추출
                              const numbers = value.replace(/[^0-9]/g, "");
                              // 자동 포맷팅 (YYYY-MM-DD)
                              if (numbers.length <= 4) {
                                value = numbers;
                              } else if (numbers.length <= 6) {
                                value = `${numbers.slice(0, 4)}-${numbers.slice(
                                  4
                                )}`;
                              } else {
                                value = `${numbers.slice(0, 4)}-${numbers.slice(
                                  4,
                                  6
                                )}-${numbers.slice(6, 8)}`;
                              }
                            }
                            // 등록일자 필드 처리 (한글 형식: YYYY년 MM월 DD일)
                            else if (col.key === "registrationDate") {
                              // 숫자만 추출
                              const numbers = value.replace(/[^0-9]/g, "");
                              // 자동 포맷팅 (YYYY년 MM월 DD일)
                              if (numbers.length <= 4) {
                                value = numbers;
                              } else if (numbers.length <= 6) {
                                const year = numbers.slice(0, 4);
                                const month = parseInt(numbers.slice(4));
                                value = `${year}년 ${month}월`;
                              } else if (numbers.length <= 8) {
                                const year = numbers.slice(0, 4);
                                const month = parseInt(numbers.slice(4, 6));
                                const day = parseInt(numbers.slice(6));
                                value = `${year}년 ${month}월 ${day}일`;
                              }
                            }
                            // 연락처 필드 처리
                            else if (col.key === "contact") {
                              const numbers = value.replace(/[^0-9]/g, "");
                              // 자동 포맷팅 (010-nnnn-nnnn)
                              if (numbers.length <= 3) {
                                value = numbers;
                              } else if (numbers.length <= 7) {
                                value = `${numbers.slice(0, 3)}-${numbers.slice(
                                  3
                                )}`;
                              } else {
                                value = `${numbers.slice(0, 3)}-${numbers.slice(
                                  3,
                                  7
                                )}-${numbers.slice(7, 11)}`;
                              }
                            }
                            // 결제금액 필드 처리
                            else if (col.key === "paymentAmount") {
                              value = value.replace(/[^0-9]/g, "");
                            }

                            if (isEditing) {
                              setEditValue(value);
                              // 편집 중일 때도 실시간으로 값을 저장 (다른 곳 클릭해도 값 유지)
                              // manager가 변경되면 teamLeader도 함께 업데이트
                              if (col.key === "manager") {
                                const updatedRows = [...rows];
                                const row = { ...updatedRows[rowIndex] };
                                (row as any).manager = value.trim();
                                (row as any).teamLeader = getTeamLeader(
                                  value.trim()
                                );
                                setRows(updatedRows);
                              } else {
                                setCellValue(rowIndex, col.key, value);
                              }
                            } else {
                              // manager가 변경되면 teamLeader도 함께 업데이트
                              if (col.key === "manager") {
                                const updatedRows = [...rows];
                                const row = { ...updatedRows[rowIndex] };
                                (row as any).manager = value.trim();
                                (row as any).teamLeader = getTeamLeader(
                                  value.trim()
                                );
                                setRows(updatedRows);
                              } else {
                                setCellValue(rowIndex, col.key, value);
                              }
                            }
                          }}
                          onFocus={(e) => {
                            // 드래그 중이면 자동완성 표시하지 않음
                            if (isSelecting) {
                              return;
                            }

                            // 편집 모드가 아니거나 현재 편집 중인 셀인 경우에만 처리
                            if (
                              !isEditing ||
                              (editingCell?.row === rowIndex &&
                                editingCell?.col === colIndex)
                            ) {
                              setSelectedCell({ row: rowIndex, col: colIndex });
                              const cellValue = getCellValue(row, col.key);
                              setEditValue(cellValue);
                              setEditingCell({ row: rowIndex, col: colIndex });

                              // 기존 타이머 취소 (드롭다운이 사라지지 않도록)
                              if (autocompleteTimeoutRef.current) {
                                clearTimeout(autocompleteTimeoutRef.current);
                                autocompleteTimeoutRef.current = null;
                              }

                              // 자동완성 표시 (자동완성 필드인 경우 바로 표시)
                              // 약간의 지연을 주어 DOM 업데이트 후 표시
                              // requestAnimationFrame을 두 번 사용하여 DOM이 완전히 업데이트된 후 표시
                              requestAnimationFrame(() => {
                                requestAnimationFrame(() => {
                                  showAutocomplete(
                                    rowIndex,
                                    colIndex,
                                    cellValue
                                  );
                                });
                              });
                              // 스크롤 없이 부드럽게 처리
                              requestAnimationFrame(() => {
                                if (inputRef.current) {
                                  inputRef.current.select();
                                }
                              });
                            }
                          }}
                          onBlur={(e) => {
                            // 자동완성 드롭다운을 클릭했는지 확인
                            const relatedTarget =
                              e.relatedTarget as HTMLElement;
                            const isClickingAutocomplete =
                              autocompleteRef.current &&
                              (autocompleteRef.current.contains(
                                relatedTarget
                              ) ||
                                autocompleteRef.current.contains(
                                  e.target as HTMLElement
                                ));

                            // 자동완성 필드이고 입력 중일 때는 드롭다운을 유지
                            const isAutocompleteField =
                              col.key === "courseType" ||
                              col.key === "course" ||
                              col.key === "institution" ||
                              col.key === "education" ||
                              col.key === "region" ||
                              col.key === "subRegion";

                            // 자동완성 클릭을 기다리기 위해 약간의 지연
                            if (autocompleteTimeoutRef.current) {
                              clearTimeout(autocompleteTimeoutRef.current);
                            }

                            autocompleteTimeoutRef.current = setTimeout(() => {
                              // 자동완성을 클릭했다면 숨기지 않음
                              if (isClickingAutocomplete) {
                                return;
                              }

                              // 자동완성 필드이고 편집 중일 때는 드롭다운을 절대 숨기지 않음
                              if (
                                isAutocompleteField &&
                                isEditing &&
                                editingCell?.row === rowIndex &&
                                editingCell?.col === colIndex
                              ) {
                                return; // 드롭다운 유지
                              }

                              // 자동완성 필드가 아니거나 편집 모드가 아닐 때만 숨김
                              // onBlur에서 값 저장 (다른 곳 클릭해도 입력값 유지)
                              if (isEditing && editingCell) {
                                const currentValue =
                                  e.target.value || editValue || "";
                                // 현재 입력된 값을 확실히 저장
                                setCellValue(
                                  editingCell.row,
                                  col.key,
                                  currentValue
                                );
                                setEditValue(currentValue);
                                // 편집 모드 해제
                                setEditingCell(null);
                              }
                              // 자동완성 숨김 (자동완성 필드가 아니거나 편집 모드가 아닐 때만)
                              setAutocompleteVisible(null);
                            }, 300); // 적절한 지연 시간
                          }}
                          onKeyDown={(e) => {
                            // 복사/붙여넣기는 onPaste와 기본 브라우저 동작에 맡김
                            if (
                              (e.ctrlKey || e.metaKey) &&
                              (e.key === "c" || e.key === "v")
                            ) {
                              // 기본 동작 허용
                              return;
                            }

                            // 자동완성 키보드 네비게이션
                            if (
                              autocompleteVisible &&
                              autocompleteVisible.row === rowIndex &&
                              autocompleteVisible.col === colIndex &&
                              autocompleteOptions.length > 0
                            ) {
                              if (e.key === "ArrowDown") {
                                e.preventDefault();
                                setAutocompleteSelectedIndex((prev) => {
                                  const newIndex =
                                    prev < autocompleteOptions.length - 1
                                      ? prev + 1
                                      : prev;
                                  // 스크롤 처리
                                  setTimeout(() => {
                                    if (autocompleteRef.current) {
                                      const selectedElement = autocompleteRef
                                        .current.children[
                                        newIndex
                                      ] as HTMLElement;
                                      if (selectedElement) {
                                        selectedElement.scrollIntoView({
                                          block: "nearest",
                                          behavior: "smooth",
                                        });
                                      }
                                    }
                                  }, 0);
                                  return newIndex;
                                });
                                return;
                              }
                              if (e.key === "ArrowUp") {
                                e.preventDefault();
                                setAutocompleteSelectedIndex((prev) => {
                                  const newIndex = prev > 0 ? prev - 1 : 0;
                                  // 스크롤 처리
                                  setTimeout(() => {
                                    if (autocompleteRef.current) {
                                      const selectedElement = autocompleteRef
                                        .current.children[
                                        newIndex
                                      ] as HTMLElement;
                                      if (selectedElement) {
                                        selectedElement.scrollIntoView({
                                          block: "nearest",
                                          behavior: "smooth",
                                        });
                                      }
                                    }
                                  }, 0);
                                  return newIndex;
                                });
                                return;
                              }
                              if (e.key === "Enter") {
                                e.preventDefault();
                                const selectedOption =
                                  autocompleteOptions[
                                    autocompleteSelectedIndex
                                  ] || autocompleteOptions[0];
                                // 값 저장 (순서 중요: 먼저 editValue, 그 다음 cellValue)
                                setEditValue(selectedOption);
                                setCellValue(rowIndex, col.key, selectedOption);
                                setAutocompleteVisible(null);

                                // 입력 필드에 값 설정
                                if (inputRef.current) {
                                  inputRef.current.value = selectedOption;
                                }

                                // 편집 모드 유지 (다음 셀로 이동하지 않음)
                                // finishEditing()을 호출하지 않고 편집 모드를 유지하여 값이 확실히 저장되도록 함
                                setTimeout(() => {
                                  // 값이 확실히 저장되도록 한 번 더 확인
                                  setCellValue(
                                    rowIndex,
                                    col.key,
                                    selectedOption
                                  );
                                  // 그 다음 편집 모드 해제
                                  setEditingCell(null);
                                }, 50);
                                return;
                              }
                              if (e.key === "Escape") {
                                e.preventDefault();
                                setAutocompleteVisible(null);
                                return;
                              }
                            }

                            if (
                              e.key === "Enter" ||
                              (e.key === "Tab" && !e.shiftKey)
                            ) {
                              e.preventDefault();
                              setAutocompleteVisible(null);
                              finishEditing();
                              // 다음 셀로 이동 (save 컬럼 제외)
                              let nextColIndex = colIndex + 1;
                              // save 컬럼이 있으면 건너뛰기
                              while (
                                nextColIndex < columns.length &&
                                columns[nextColIndex]?.key === "save"
                              ) {
                                nextColIndex++;
                              }

                              if (nextColIndex < columns.length) {
                                setSelectedCell({
                                  row: rowIndex,
                                  col: nextColIndex,
                                });
                                setTimeout(() => {
                                  const nextCol = columns[nextColIndex];
                                  if (nextCol) {
                                    setEditingCell({
                                      row: rowIndex,
                                      col: nextColIndex,
                                    });
                                    const nextValue = getCellValue(
                                      rows[rowIndex],
                                      nextCol.key
                                    );
                                    setEditValue(nextValue);
                                    setTimeout(() => {
                                      inputRef.current?.focus();
                                      inputRef.current?.select();
                                    }, 0);
                                  }
                                }, 0);
                              } else if (rowIndex < rows.length - 1) {
                                // 다음 행의 첫 번째 컬럼으로
                                setSelectedCell({ row: rowIndex + 1, col: 0 });
                                setTimeout(() => {
                                  setEditingCell({ row: rowIndex + 1, col: 0 });
                                  const nextValue = getCellValue(
                                    rows[rowIndex + 1],
                                    columns[0].key
                                  );
                                  setEditValue(nextValue);
                                  setTimeout(() => {
                                    inputRef.current?.focus();
                                    inputRef.current?.select();
                                  }, 0);
                                }, 0);
                              }
                            } else if (e.key === "Tab" && e.shiftKey) {
                              e.preventDefault();
                              finishEditing();
                              // 이전 셀로 이동 (save 컬럼 제외)
                              let prevColIndex = colIndex - 1;
                              // save 컬럼이 있으면 건너뛰기
                              while (
                                prevColIndex >= 0 &&
                                columns[prevColIndex]?.key === "save"
                              ) {
                                prevColIndex--;
                              }

                              if (prevColIndex >= 0) {
                                setSelectedCell({
                                  row: rowIndex,
                                  col: prevColIndex,
                                });
                                setTimeout(() => {
                                  setEditingCell({
                                    row: rowIndex,
                                    col: prevColIndex,
                                  });
                                  const prevValue = getCellValue(
                                    rows[rowIndex],
                                    columns[prevColIndex].key
                                  );
                                  setEditValue(prevValue);
                                  setTimeout(() => {
                                    inputRef.current?.focus();
                                    inputRef.current?.select();
                                  }, 0);
                                }, 0);
                              } else if (rowIndex > 0) {
                                // 이전 행의 마지막 컬럼으로
                                let lastColIndex = columns.length - 1;
                                while (
                                  lastColIndex >= 0 &&
                                  columns[lastColIndex]?.key === "save"
                                ) {
                                  lastColIndex--;
                                }
                                if (lastColIndex >= 0) {
                                  setSelectedCell({
                                    row: rowIndex - 1,
                                    col: lastColIndex,
                                  });
                                  setTimeout(() => {
                                    setEditingCell({
                                      row: rowIndex - 1,
                                      col: lastColIndex,
                                    });
                                    const prevValue = getCellValue(
                                      rows[rowIndex - 1],
                                      columns[lastColIndex].key
                                    );
                                    setEditValue(prevValue);
                                    setTimeout(() => {
                                      inputRef.current?.focus();
                                      inputRef.current?.select();
                                    }, 0);
                                  }, 0);
                                }
                              }
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              setEditingCell(null);
                              setEditValue("");
                            } else if (
                              e.key === "ArrowUp" ||
                              e.key === "ArrowDown" ||
                              e.key === "ArrowLeft" ||
                              e.key === "ArrowRight"
                            ) {
                              // 편집 중 화살표 키는 항상 셀 이동 (입력창 내 커서 이동은 방지)
                              e.preventDefault();
                              finishEditing();

                              let newRow = rowIndex;
                              let newCol = colIndex;

                              if (e.key === "ArrowUp" && rowIndex > 0) {
                                newRow = rowIndex - 1;
                              } else if (
                                e.key === "ArrowDown" &&
                                rowIndex < rows.length - 1
                              ) {
                                newRow = rowIndex + 1;
                              } else if (
                                e.key === "ArrowLeft" &&
                                colIndex > 0
                              ) {
                                newCol = colIndex - 1;
                              } else if (
                                e.key === "ArrowRight" &&
                                colIndex < columns.length - 1
                              ) {
                                // save 컬럼 건너뛰기
                                let nextCol = colIndex + 1;
                                while (
                                  nextCol < columns.length &&
                                  columns[nextCol]?.key === "save"
                                ) {
                                  nextCol++;
                                }
                                if (nextCol < columns.length) {
                                  newCol = nextCol;
                                }
                              }

                              if (newRow !== rowIndex || newCol !== colIndex) {
                                setSelectedCell({ row: newRow, col: newCol });
                                const targetColKey = columns[newCol].key;
                                const cellValue = getCellValue(
                                  rows[newRow],
                                  targetColKey
                                );
                                setEditValue(cellValue);
                                setEditingCell({ row: newRow, col: newCol });
                                setTimeout(() => {
                                  inputRef.current?.focus();
                                  inputRef.current?.select();
                                }, 0);
                              }
                            }
                          }}
                          onPaste={(e) => {
                            e.preventDefault();
                            e.stopPropagation();

                            const pasteData =
                              e.clipboardData.getData("text/plain");
                            if (!pasteData || !pasteData.trim()) {
                              return;
                            }

                            // 엑셀처럼 탭/줄바꿈으로 구분된 데이터 처리
                            const lines = pasteData.split(/\r?\n/);
                            const pasteRows: string[][] = [];

                            for (const line of lines) {
                              const trimmed = line.trim();
                              if (trimmed) {
                                pasteRows.push(line.split("\t"));
                              }
                            }

                            if (pasteRows.length === 0) {
                              return;
                            }

                            // 현재 입력 중인 셀 값을 먼저 업데이트
                            if (isEditing) {
                              finishEditing();
                            }

                            let lastTargetRow = rowIndex;
                            let lastTargetCol = colIndex;

                            // 모든 셀 값 업데이트
                            const updatedRows = [...rows];

                            pasteRows.forEach((pasteRow, rowOffset) => {
                              pasteRow.forEach((cell, colOffset) => {
                                const targetRow = rowIndex + rowOffset;
                                const targetCol = colIndex + colOffset;

                                // 행 범위 체크
                                if (targetRow >= rows.length) {
                                  return;
                                }

                                // 컬럼 범위 체크 (save 컬럼 제외)
                                if (targetCol >= columns.length) {
                                  return;
                                }

                                const targetColKey = columns[targetCol]?.key;
                                if (targetColKey && targetColKey !== "save") {
                                  const cellValue = cell.trim();

                                  // 직접 setCellValue 호출
                                  const row = { ...updatedRows[targetRow] };

                                  if (targetColKey === "subjectCount") {
                                    const numValue = parseInt(cellValue) || 0;
                                    row.subjectTheoryCount = numValue;
                                    row.subjectFaceToFaceCount = 0;
                                    row.subjectPracticeCount = 0;
                                  } else if (targetColKey === "paymentAmount") {
                                    const numValue =
                                      parseInt(
                                        cellValue.replace(/[^0-9]/g, "")
                                      ) || 0;
                                    row.paymentAmount = numValue;
                                  } else if (targetColKey === "contact") {
                                    row.contact = formatPhone(cellValue);
                                  } else if (
                                    targetColKey === "paymentDate" ||
                                    targetColKey === "classStartDate" ||
                                    targetColKey === "practiceScheduledDate"
                                  ) {
                                    row[targetColKey] = formatDate(cellValue);
                                  } else {
                                    (row as any)[targetColKey] = cellValue;
                                  }

                                  updatedRows[targetRow] = row;
                                  lastTargetRow = targetRow;
                                  lastTargetCol = targetCol;
                                }
                              });
                            });

                            // 한 번에 모든 행 업데이트
                            setRows(updatedRows);

                            // 마지막 붙여넣기 셀로 포커스 이동
                            setTimeout(() => {
                              setSelectedCell({
                                row: lastTargetRow,
                                col: lastTargetCol,
                              });
                              const targetColKey = columns[lastTargetCol]?.key;
                              if (targetColKey && targetColKey !== "save") {
                                setEditingCell({
                                  row: lastTargetRow,
                                  col: lastTargetCol,
                                });
                                const nextValue = getCellValue(
                                  updatedRows[lastTargetRow],
                                  targetColKey
                                );
                                setEditValue(nextValue);
                                setTimeout(() => {
                                  if (inputRef.current) {
                                    inputRef.current.focus();
                                    inputRef.current.select();
                                  }
                                }, 10);
                              }
                            }, 10);
                          }}
                          className="w-full h-full px-2 py-2 border-0 outline-none bg-transparent text-gray-900 dark:text-gray-300 text-sm focus:bg-transparent dark:focus:bg-transparent focus:ring-0 focus:outline-none placeholder:text-gray-300 dark:placeholder:text-gray-400"
                        />
                      )}
                      {/* 자동완성 드롭다운 */}
                      {autocompleteVisible &&
                        autocompleteVisible.row === rowIndex &&
                        autocompleteVisible.col === colIndex &&
                        autocompleteOptions.length > 0 && (
                          <div
                            ref={autocompleteRef}
                            className="absolute z-50 mt-1 w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-md shadow-lg max-h-60 overflow-auto"
                            style={{
                              top: "100%",
                              left: 0,
                            }}
                            onMouseDown={(e) => {
                              // 드롭다운 클릭 시 input blur 방지
                              e.preventDefault();
                              e.stopPropagation();
                            }}
                          >
                            {autocompleteOptions.map((option, idx) => (
                              <div
                                key={idx}
                                className={`px-3 py-2 cursor-pointer text-sm text-gray-900 dark:text-gray-200 ${
                                  idx === autocompleteSelectedIndex
                                    ? "bg-gray-100 dark:bg-gray-300 opacity-90"
                                    : "hover:bg-gray-100 dark:hover:bg-gray-100 opacity-90"
                                }`}
                                onMouseEnter={() => {
                                  // 마우스 호버 시 선택 인덱스 업데이트
                                  setAutocompleteSelectedIndex(idx);
                                }}
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  // 타이머 취소
                                  if (autocompleteTimeoutRef.current) {
                                    clearTimeout(
                                      autocompleteTimeoutRef.current
                                    );
                                  }
                                  setEditValue(option);
                                  setCellValue(rowIndex, col.key, option);
                                  setAutocompleteVisible(null);
                                  if (inputRef.current) {
                                    inputRef.current.value = option;
                                    // 포커스를 유지하여 편집 모드 유지
                                    setTimeout(() => {
                                      if (inputRef.current) {
                                        inputRef.current.focus();
                                      }
                                    }, 10);
                                  }
                                }}
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                }}
                              >
                                {option}
                              </div>
                            ))}
                          </div>
                        )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default ExcelTable;
