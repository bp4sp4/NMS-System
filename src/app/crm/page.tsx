"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback } from "react";
import Header from "@/components/Navigation";
import { supabase } from "@/lib/supabase";
import {
  getInstitutionAbbreviation,
  formatPhoneNumber,
  unformatPhoneNumber,
} from "@/lib/utils";
import * as XLSX from "xlsx";
import styles from "./page.module.css";

interface CRMDBData {
  id: string;
  branch: string;
  team: string;
  manager: string;
  customerType: string;
  courseType: string;
  course: string;
  institution: string;
  customerName: string;
  contact: string;
  education: string;
  region: string;
  subRegion: string;
  status: string;
  registrationDate: string;
  lastContactDate: string;
  notes: string;
  paymentDate: string;
  classStartDate: string;
  studentId: string;
  paymentAmount: number;
  commission: number;
  // 학점은행제 계약고객용 필드들
  subjectTheoryCount: number;
  subjectFaceToFaceCount: number;
  subjectPracticeCount: number;
  inflowPath: string;
  // 환불 상태
  refund_status?: string;
}

export default function CRMDBPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [filters, setFilters] = useState({
    year: "", // 전체 연도
    month: "전체", // 전체 월
  });

  // 업셀링 상태
  const [isUpsellingOpen, setIsUpsellingOpen] = useState(false);
  const [selectedUpsellingCourse, setSelectedUpsellingCourse] = useState("");
  const [upsellingDropdownPosition, setUpsellingDropdownPosition] = useState<
    "left" | "right"
  >("left");

  const [selectedItems, setSelectedItems] = useState<string[]>([]);
  const [selectAll, setSelectAll] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [crmData, setCrmData] = useState<CRMDBData[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);

  // 검색 텍스트 하이라이트 함수
  const highlightSearchTerm = (text: string, searchTerm: string) => {
    if (!searchTerm.trim()) return text;

    const regex = new RegExp(`(${searchTerm})`, "gi");
    const parts = text.split(regex);

    return parts.map((part, index) =>
      regex.test(part) ? (
        <span key={index} className="bg-yellow-200 text-yellow-900 font-medium">
          {part}
        </span>
      ) : (
        part
      )
    );
  };

  // 페이지네이션 상태
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 15;

  // 데이터베이스에서 CRM 데이터 가져오기
  const fetchCRMData = useCallback(async () => {
    if (!user?.name) return;

    setIsLoadingData(true);
    try {
      let query = supabase
        .from("customers")
        .select("*")
        .order("created_at", { ascending: false });

      // 브랜드마케팅본부가 아닌 경우 담당자 필터 추가
      if (user.branch !== "브랜드마케팅본부") {
        query = query.eq("manager", user.name);
      }

      const { data, error } = await query;

      if (error) {
        logger.error("CRM 데이터 가져오기 오류:", error);
        return;
      }

      const mappedData =
        data?.map((item) => ({
          id: item.id,
          branch: item.branch || "",
          team: item.team || "",
          manager: item.manager || "",
          customerType: item.customer_type || "",
          courseType: item.course_type || "",
          course: item.detail_course || "",
          institution: item.institution || "",
          customerName: item.customer_name || "",
          contact: item.contact || "",
          education: item.education || "",
          region: item.region || "",
          subRegion: item.sub_region || "",
          status: item.status || "",
          registrationDate: item.created_at?.split("T")[0] || "",
          lastContactDate: item.updated_at?.split("T")[0] || "",
          notes: item.notes || "",
          paymentDate: item.payment_date || "",
          classStartDate: item.class_start_date || "",
          studentId: item.student_id || "",
          paymentAmount: item.payment_amount || 0,
          commission: item.commission || 0,
          subjectTheoryCount: item.subject_theory_count || 0,
          subjectFaceToFaceCount: item.subject_face_to_face_count || 0,
          subjectPracticeCount: item.subject_practice_count || 0,
          inflowPath: item.inflow_path || "",
          // 환불 상태
          refund_status: item.refund_status || "none",
        })) || [];

      setCrmData(mappedData);
    } catch (error) {
      logger.error("CRM 데이터 가져오기 오류:", error);
    } finally {
      setIsLoadingData(false);
    }
  }, [user]);

  useEffect(() => {
    if (!isLoading && !user) {
      router.push("/auth/login");
    } else if (user) {
      fetchCRMData();
    }
  }, [user, isLoading, router, fetchCRMData]);

  // 필터링된 데이터
  const filteredCRMData = crmData.filter((item) => {
    // 검색 필터링 (정규화된 연락처 포함)
    const normalizeContact = (contact: string) => contact.replace(/[-\s]/g, "");
    const normalizeSearchTerm = searchTerm.replace(/[-\s]/g, "");

    const matchesSearch =
      searchTerm === "" ||
      item.customerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      normalizeContact(item.contact).includes(normalizeSearchTerm) ||
      item.institution.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.manager.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.branch.toLowerCase().includes(searchTerm.toLowerCase());

    // 날짜 필터링 (결제일자 기준)
    const paymentDate = new Date(item.paymentDate);
    const itemYear = paymentDate.getFullYear().toString();
    const itemMonth = paymentDate.getMonth() + 1;

    const matchesYear = filters.year === "" || itemYear === filters.year;

    let matchesMonth = true;
    if (filters.month !== "전체") {
      const monthMap: { [key: string]: number } = {
        "1월": 1,
        "2월": 2,
        "3월": 3,
        "4월": 4,
        "5월": 5,
        "6월": 6,
        "7월": 7,
        "8월": 8,
        "9월": 9,
        "10월": 10,
        "11월": 11,
        "12월": 12,
      };
      const targetMonth = monthMap[filters.month];
      matchesMonth = targetMonth ? itemMonth === targetMonth : true;
    }

    return matchesSearch && matchesYear && matchesMonth;
  });

  // 페이지네이션
  const totalPages = Math.ceil(filteredCRMData.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentCRMData = filteredCRMData.slice(startIndex, endIndex);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  // 체크박스 처리
  const handleSelectAll = () => {
    if (selectAll) {
      setSelectedItems([]);
    } else {
      setSelectedItems(currentCRMData.map((item) => item.id));
    }
    setSelectAll(!selectAll);
  };

  const handleSelectItem = (id: string) => {
    if (selectedItems.includes(id)) {
      setSelectedItems(selectedItems.filter((item) => item !== id));
    } else {
      setSelectedItems([...selectedItems, id]);
    }
  };

  // 업셀링 버튼 클릭 처리
  const handleUpsellingToggle = (event: React.MouseEvent) => {
    const buttonRect = event.currentTarget.getBoundingClientRect();
    const viewportWidth = window.innerWidth;

    // 버튼이 화면 오른쪽 절반에 있으면 드롭다운을 오른쪽 정렬
    const shouldAlignRight = buttonRect.left + 400 > viewportWidth;
    setUpsellingDropdownPosition(shouldAlignRight ? "right" : "left");

    setIsUpsellingOpen(!isUpsellingOpen);
  };

  // 업셀링 처리
  const handleUpselling = (course: string) => {
    setSelectedUpsellingCourse(course);
    setIsUpsellingOpen(false);
    // 업셀링 로직 구현
    logger.log("업셀링:", course, selectedItems);
  };

  // 삭제 처리
  const handleDelete = async () => {
    if (selectedItems.length === 0) return;

    try {
      const { error } = await supabase
        .from("customers")
        .delete()
        .in("id", selectedItems);

      if (error) {
        logger.error("삭제 오류:", error);
        alert("삭제에 실패했습니다.");
        return;
      }

      alert("선택된 항목이 삭제되었습니다.");
      setSelectedItems([]);
      setSelectAll(false);
      fetchCRMData();
    } catch (error) {
      logger.error("삭제 오류:", error);
      alert("삭제 중 오류가 발생했습니다.");
    }
  };

  // 엑셀 다운로드 처리
  const handleExcelDownload = () => {
    try {
      // 필터링된 데이터를 엑셀 형식으로 변환
      const excelData = filteredCRMData.map((item) => ({
        지점: item.branch,
        팀: item.team,
        담당자: item.manager,
        과정분류: item.courseType,
        과정: item.course,
        기관: item.institution,
        고객명: item.customerName,
        연락처: item.contact,
        학력: item.education,
        지역: item.region,
        등록일: item.registrationDate,
        결제일: item.paymentDate,
        결제금액: item.paymentAmount,
        수수료: item.commission,
        과목분류:
          item.courseType === "학점은행제"
            ? `${
                item.subjectTheoryCount > 0
                  ? `이론:${item.subjectTheoryCount}`
                  : ""
              }${
                item.subjectFaceToFaceCount > 0
                  ? ` 대면:${item.subjectFaceToFaceCount}`
                  : ""
              }${
                item.subjectPracticeCount > 0
                  ? ` 실습:${item.subjectPracticeCount}`
                  : ""
              }`.trim()
            : "-",
        유입경로: item.inflowPath,
        상태: item.status,
      }));

      // 워크시트 생성
      const ws = XLSX.utils.json_to_sheet(excelData);

      // 열 너비 자동 조정
      const colWidths = [
        { wch: 10 }, // 지점
        { wch: 8 }, // 팀
        { wch: 10 }, // 담당자
        { wch: 12 }, // 과정분류
        { wch: 15 }, // 과정
        { wch: 15 }, // 기관
        { wch: 10 }, // 고객명
        { wch: 15 }, // 연락처
        { wch: 12 }, // 학력
        { wch: 12 }, // 지역
        { wch: 12 }, // 등록일
        { wch: 12 }, // 결제금액
        { wch: 10 }, // 수수료
        { wch: 15 }, // 과목분류
        { wch: 10 }, // 유입경로
        { wch: 10 }, // 상태
      ];
      ws["!cols"] = colWidths;

      // 워크북 생성
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "고객관리");

      // 파일명 생성 (현재 날짜 포함)
      const now = new Date();
      const dateString = now.toISOString().split("T")[0];
      const fileName = `고객관리_${dateString}.xlsx`;

      // 엑셀 파일 다운로드
      XLSX.writeFile(wb, fileName);

      alert("엑셀 파일이 성공적으로 다운로드되었습니다.");
    } catch (error) {
      logger.error("엑셀 다운로드 오류:", error);
      alert("엑셀 파일 다운로드 중 오류가 발생했습니다.");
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

  if (!user) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <p className="text-gray-600">로그인이 필요합니다.</p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <Header />

      <div className="max-w-full mx-auto px-6 py-8">
        {/* 메인 콘텐츠 */}
        <div>
          {/* 필터 및 액션 */}
          <div className={styles.filterSection}>
            <div className={styles.filterControls}>
              <select
                className={styles.filterSelect}
                style={{ minWidth: "120px", height: "40px", fontSize: "16px" }}
                value={filters.year}
                onChange={(e) =>
                  setFilters({ ...filters, year: e.target.value })
                }
              >
                <option value="">전체</option>
                <option value="2020">2020</option>
                <option value="2021">2021</option>
                <option value="2022">2022</option>
                <option value="2023">2023</option>
                <option value="2024">2024</option>
                <option value="2025">2025</option>
                <option value="2026">2026</option>
                <option value="2027">2027</option>
              </select>
              <select
                className={styles.filterSelect}
                style={{ minWidth: "120px", height: "40px", fontSize: "16px" }}
                value={filters.month}
                onChange={(e) =>
                  setFilters({ ...filters, month: e.target.value })
                }
              >
                <option value="전체">전체</option>
                <option value="1월">1월</option>
                <option value="2월">2월</option>
                <option value="3월">3월</option>
                <option value="4월">4월</option>
                <option value="5월">5월</option>
                <option value="6월">6월</option>
                <option value="7월">7월</option>
                <option value="8월">8월</option>
                <option value="9월">9월</option>
                <option value="10월">10월</option>
                <option value="11월">11월</option>
                <option value="12월">12월</option>
              </select>

              <input
                type="text"
                className={styles.searchInput}
                style={{ minWidth: "300px", height: "40px", fontSize: "16px" }}
                placeholder="고객명, 연락처, 과정 검색..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>

            <div className={styles.actionButtons}>
              {/* 업셀링 */}
              <div className={styles.upsellingContainer}>
                <button
                  className={styles.upsellingButton}
                  onClick={handleUpsellingToggle}
                >
                  업셀링
                </button>
                {isUpsellingOpen && (
                  <div
                    className={`${styles.upsellingDropdown} ${
                      upsellingDropdownPosition === "right"
                        ? styles.upsellingDropdownRight
                        : ""
                    }`}
                  >
                    <div
                      className={styles.upsellingOption}
                      onClick={() => handleUpselling("사회복지사2급")}
                    >
                      사회복지사2급
                    </div>
                    <div
                      className={styles.upsellingOption}
                      onClick={() => handleUpselling("보육교사2급")}
                    >
                      보육교사2급
                    </div>
                    <div
                      className={styles.upsellingOption}
                      onClick={() => handleUpselling("한국어교원")}
                    >
                      한국어교원
                    </div>
                    <div
                      className={styles.upsellingOption}
                      onClick={() => handleUpselling("평생교육사")}
                    >
                      평생교육사
                    </div>
                    <div
                      className={styles.upsellingOption}
                      onClick={() => handleUpselling("아동학사")}
                    >
                      아동학사
                    </div>
                    <div
                      className={styles.upsellingOption}
                      onClick={() => handleUpselling("사회복지학사")}
                    >
                      사회복지학사
                    </div>
                  </div>
                )}
                {selectedUpsellingCourse && (
                  <div className={styles.selectedUpselling}>
                    <span className={styles.selectedUpsellingText}>
                      {selectedUpsellingCourse}
                    </span>
                    <button
                      className={styles.clearUpsellingButton}
                      onClick={() => setSelectedUpsellingCourse("")}
                    >
                      ×
                    </button>
                  </div>
                )}
              </div>

              <button
                className={styles.excelDownloadButton}
                onClick={handleExcelDownload}
                disabled={filteredCRMData.length === 0}
              >
                엑셀 다운로드
              </button>

              <button
                className={styles.deleteButton}
                onClick={handleDelete}
                disabled={selectedItems.length === 0}
              >
                삭제
              </button>
            </div>
          </div>

          {/* 빠른 통계 */}
          <div className={styles.quickStats}>
            <div className={styles.quickStatItem}>
              <span className={styles.quickStatLabel}>총 고객:</span>
              <span className={styles.quickStatValue}>{crmData.length}명</span>
            </div>
          </div>

          {/* CRM 데이터 테이블 */}
          {isLoadingData ? (
            <div className={styles.loadingContainer}>
              <div className={styles.loadingSpinner}></div>
              <p className={styles.loadingText}>데이터를 불러오는 중...</p>
            </div>
          ) : filteredCRMData.length === 0 ? (
            <div className={styles.emptyState}>
              <div className={styles.emptyIcon}>📊</div>
              <h3 className={styles.emptyTitle}>데이터가 없습니다</h3>
              <p className={styles.emptyDescription}>
                검색 조건에 맞는 고객 데이터가 없습니다.
              </p>
            </div>
          ) : (
            <div className={styles.tableContainer}>
              <div className={styles.tableWrapper}>
                <table className={styles.table}>
                  <thead className={styles.tableHeader}>
                    <tr>
                      <th className={styles.tableHeaderCell}>
                        <input
                          type="checkbox"
                          checked={selectAll}
                          onChange={handleSelectAll}
                          className={styles.checkbox}
                        />
                      </th>
                      <th className={styles.tableHeaderCell}>지점</th>
                      <th className={styles.tableHeaderCell}>팀</th>
                      <th className={styles.tableHeaderCell}>담당자</th>
                      <th className={styles.tableHeaderCell}>과정분류</th>
                      <th className={styles.tableHeaderCell}>세부과정</th>
                      <th className={styles.tableHeaderCell}>기관명</th>
                      <th className={styles.tableHeaderCell}>개강반</th>
                      <th className={styles.tableHeaderCell}>학생아이디</th>
                      <th className={styles.tableHeaderCell}>고객명</th>
                      <th className={styles.tableHeaderCell}>연락처</th>
                      <th className={styles.tableHeaderCell}>최종학력</th>
                      <th className={styles.tableHeaderCell}>지역</th>
                      <th className={styles.tableHeaderCell}>세부지역</th>
                      <th className={styles.tableHeaderCell}>결제일자</th>
                      <th className={styles.tableHeaderCell}>결제금액</th>
                      <th className={styles.tableHeaderCell}>과목수</th>
                      <th className={styles.tableHeaderCell}>수당</th>
                    </tr>
                  </thead>
                  <tbody className={styles.tableBody}>
                    {currentCRMData.map((item) => (
                      <tr
                        key={item.id}
                        className={`${
                          item.refund_status === "completed"
                            ? "bg-red-50 hover:bg-red-100"
                            : item.customerType === "계약고객"
                            ? styles.contractCustomerRow
                            : styles.prospectiveCustomerRow
                        }`}
                      >
                        <td className={styles.tableCell}>
                          <input
                            type="checkbox"
                            checked={selectedItems.includes(item.id)}
                            onChange={() => handleSelectItem(item.id)}
                            className={styles.checkbox}
                          />
                        </td>
                        <td className={styles.tableCell}>{item.branch}</td>
                        <td className={styles.tableCell}>{item.team}</td>
                        <td className={styles.tableCell}>{item.manager}</td>
                        <td className={styles.tableCell}>{item.courseType}</td>
                        <td className={styles.tableCell}>
                          {item.course || "-"}
                        </td>
                        <td className={styles.tableCell}>
                          {highlightSearchTerm(
                            getInstitutionAbbreviation(item.institution),
                            searchTerm
                          )}
                        </td>
                        <td className={styles.tableCell}>
                          {item.classStartDate || "-"}
                        </td>
                        <td className={styles.tableCell}>
                          {item.studentId || "-"}
                        </td>
                        <td className={styles.tableCell}>
                          {highlightSearchTerm(item.customerName, searchTerm)}
                        </td>
                        <td className={styles.tableCell}>
                          {highlightSearchTerm(
                            formatPhoneNumber(item.contact),
                            searchTerm
                          )}
                        </td>
                        <td className={styles.tableCell}>{item.education}</td>
                        <td className={styles.tableCell}>{item.region}</td>
                        <td className={styles.tableCell}>
                          {item.subRegion || "-"}
                        </td>
                        <td className={styles.tableCell}>
                          {item.paymentDate || "-"}
                        </td>
                        <td className={styles.tableCell}>
                          {item.paymentAmount > 0
                            ? `${item.paymentAmount.toLocaleString()}원`
                            : "-"}
                        </td>
                        <td className={styles.tableCell}>
                          {item.subjectTheoryCount +
                            item.subjectFaceToFaceCount +
                            item.subjectPracticeCount || "-"}
                        </td>
                        <td className={styles.tableCell}>
                          {item.commission > 0
                            ? `${item.commission.toLocaleString()}원`
                            : "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* CRM 데이터 페이지네이션 */}
          {filteredCRMData.length > 0 && totalPages > 1 && (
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

                {/* 페이지 번호 (현재 페이지 기준 10개씩) */}
                {(() => {
                  const startPage = Math.floor((currentPage - 1) / 10) * 10 + 1;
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
                          <span
                            className="icon p-icon"
                            aria-hidden="false"
                            role="presentation"
                            style={{
                              height: "24px",
                              width: "24px",
                              minWidth: "24px",
                            }}
                          >
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              viewBox="0 0 24 24"
                              className="line-icon"
                            >
                              <defs>
                                <path
                                  id="icn-navigation-more-a"
                                  d="M0 0h24v24H0z"
                                ></path>
                              </defs>
                              <g fill="#333d4b">
                                <path d="M4.8 10.4c.9 0 1.6.7 1.6 1.6 0 .4-.2.8-.5 1.1-.3.3-.7.5-1.1.5-.9 0-1.6-.7-1.6-1.6s.7-1.6 1.6-1.6z"></path>
                                <circle cx="19.2" cy="12" r="1.6"></circle>
                                <circle cx="12" cy="12" r="1.6"></circle>
                              </g>
                            </svg>
                          </span>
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
                          <span
                            className="icon p-icon"
                            aria-hidden="false"
                            role="presentation"
                            style={{
                              height: "24px",
                              width: "24px",
                              minWidth: "24px",
                            }}
                          >
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              viewBox="0 0 24 24"
                              className="line-icon"
                            >
                              <defs>
                                <path
                                  id="icn-navigation-more-a"
                                  d="M0 0h24v24H0z"
                                ></path>
                              </defs>
                              <g fill="#333d4b">
                                <path d="M4.8 10.4c.9 0 1.6.7 1.6 1.6 0 .4-.2.8-.5 1.1-.3.3-.7.5-1.1.5-.9 0-1.6-.7-1.6-1.6s.7-1.6 1.6-1.6z"></path>
                                <circle cx="19.2" cy="12" r="1.6"></circle>
                                <circle cx="12" cy="12" r="1.6"></circle>
                              </g>
                            </svg>
                          </span>
                          <button
                            onClick={() => handlePageChange(totalPages)}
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
                  <span
                    className="icon p-icon"
                    aria-hidden="false"
                    role="presentation"
                    style={{ height: "24px", width: "24px", minWidth: "24px" }}
                  >
                    <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                      <path
                        d="m9.733 17.342c-.23 0-.46-.088-.636-.264-.352-.352-.352-.922 0-1.273l3.896-3.896-3.867-3.867c-.352-.351-.352-.921 0-1.272.352-.352.921-.352 1.272 0l4.504 4.503c.169.168.264.397.264.636s-.096.468-.264.636l-4.534 4.533c-.176.176-.406.264-.636.264z"
                        fill="#b0b8c1"
                      ></path>
                    </svg>
                  </span>
                </button>
              </div>

              {/* 페이지 정보 표시 */}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
