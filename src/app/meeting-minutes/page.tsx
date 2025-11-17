"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";
import Header from "@/components/Navigation";
import { ThemeWrapper } from "@/components/ThemeWrapper";
import { useMaintenanceCheck } from "@/utils/maintenanceCheck";
import { Plus, Eye, Download, Calendar, MapPin, Users, FileText } from "lucide-react";
import { jsPDF } from "jspdf";
import html2canvas from "html2canvas";
import MeetingMinutesModal from "@/components/MeetingMinutesModal";

interface MeetingMinutes {
  id: string;
  meeting_date: string;
  location: string;
  writer: string;
  attendees: string[];
  content: string;
  decisions: string;
  special_notes: string;
  created_at: string;
  updated_at: string;
}

export default function MeetingMinutesPage() {
  const { user, isLoading } = useAuth();
  const { MaintenanceGuard } = useMaintenanceCheck();
  const [meetingMinutes, setMeetingMinutes] = useState<MeetingMinutes[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [selectedMinutes, setSelectedMinutes] = useState<MeetingMinutes | null>(null);
  const [searchTerm, setSearchTerm] = useState("");

  // 회의록 데이터 로드
  const loadMeetingMinutes = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from("meeting_minutes")
        .select("*")
        .order("meeting_date", { ascending: false });

      if (error) {
        logger.error("회의록 로드 오류:", error);
        return;
      }

      setMeetingMinutes(data || []);
    } catch (error) {
      logger.error("회의록 로드 오류:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMeetingMinutes();
  }, []);

  // 검색 필터링 (장소/작성자/내용/결정사항/참석자 전체 검색, 다중 키워드 AND 매칭)
  const filteredMinutes = meetingMinutes.filter((minutes) => {
    if (!searchTerm.trim()) return true;
    const tokens = searchTerm
      .split(/[,\s]+/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

    const haystacks = [
      minutes.location?.toLowerCase() || "",
      minutes.writer?.toLowerCase() || "",
      minutes.content?.toLowerCase() || "",
      minutes.decisions?.toLowerCase() || "",
      ...(minutes.attendees || []).map((a) => a.toLowerCase()),
    ];

    // 모든 토큰이 하나 이상의 필드에 매칭되면 통과 (AND 검색)
    return tokens.every((token) => haystacks.some((h) => h.includes(token)));
  });

  // 회의록 보기
  const handleViewMinutes = (minutes: MeetingMinutes) => {
    setSelectedMinutes(minutes);
    setShowModal(true);
  };

  const handleCreateMinutes = () => {
    setSelectedMinutes(null);
    setShowModal(true);
  };

  // 회의록 다운로드
  const handleDownloadMinutes = async (minutes: MeetingMinutes) => {
    try {
      const container = document.createElement("div");
      container.style.position = "fixed";
      container.style.left = "0";
      container.style.top = "0";
      container.style.width = "794px"; // A4 width at 96dpi
      container.style.padding = "32px";
      container.style.backgroundColor = "#ffffff";
      container.style.fontFamily = "'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
      container.style.color = "#1f2937";
      container.style.lineHeight = "1.6";
      container.style.zIndex = "-1";

      const formatTextBlock = (value: string) =>
        (value || "없음").replace(/\n/g, "<br />");

      container.innerHTML = `
        <style>
          .pdf-title { font-size: 24px; font-weight: 700; margin-bottom: 24px; text-align: center; }
          .pdf-section { margin-bottom: 16px; }
          .pdf-label { font-weight: 600; display: inline-block; width: 90px; color: #374151; }
          .pdf-block { margin-top: 8px; padding: 0px 8px 8px 8px; border: 1px solid #e5e7eb; border-radius: 8px; background-color: #f9fafb; }
        </style>
        <div>
          <div class="pdf-title">회의록</div>
          <div class="pdf-section"><span class="pdf-label">회의일</span> ${minutes.meeting_date}</div>
          <div class="pdf-section"><span class="pdf-label">장소</span> ${minutes.location}</div>
          <div class="pdf-section"><span class="pdf-label">작성자</span> ${minutes.writer}</div>
          <div class="pdf-section"><span class="pdf-label">참석자</span> ${minutes.attendees.length ? minutes.attendees.join(", ") : "없음"}</div>
          <div class="pdf-section">
            <div class="pdf-label">회의 내용</div>
            <div class="pdf-block">${formatTextBlock(minutes.content)}</div>
          </div>
          <div class="pdf-section">
            <div class="pdf-label">결정사항</div>
            <div class="pdf-block">${formatTextBlock(minutes.decisions)}</div>
          </div>
          <div class="pdf-section">
            <div class="pdf-label">특이사항</div>
            <div class="pdf-block">${formatTextBlock(minutes.special_notes)}</div>
          </div>
          <div class="pdf-section" style="text-align: right; margin-top: 32px; font-size: 12px; color: #6b7280;">
            작성일: ${new Date(minutes.created_at).toLocaleDateString("ko-KR")}
          </div>
        </div>
      `;

      document.body.appendChild(container);

      const canvas = await html2canvas(container, {
        scale: 2,
        useCORS: true,
        windowWidth: container.offsetWidth,
      });

      const imgData = canvas.toDataURL("image/png");
      const pdf = new jsPDF("p", "pt", "a4");
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      const pageHeight = pdf.internal.pageSize.getHeight();
      let position = 0;
      let heightLeft = pdfHeight;

      pdf.addImage(imgData, "PNG", 0, position, pdfWidth, pdfHeight);
      heightLeft -= pageHeight;

      while (heightLeft > 0) {
        position = heightLeft - pdfHeight;
        pdf.addPage();
        pdf.addImage(imgData, "PNG", 0, position, pdfWidth, pdfHeight);
        heightLeft -= pageHeight;
      }

      const fileName = `회의록_${minutes.meeting_date}_${minutes.location}.pdf`;
      pdf.save(fileName);

      document.body.removeChild(container);
    } catch (error) {
      logger.error("회의록 PDF 다운로드 오류:", error);
      alert("PDF 다운로드 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.");
    }
  };

  if (isLoading) {
    return (
      <ThemeWrapper>
        <div className="min-h-screen bg-gray-50 flex items-center justify-center">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
            <p className="text-gray-600">로딩 중...</p>
          </div>
        </div>
      </ThemeWrapper>
    );
  }

  return (
    <ThemeWrapper>
      <div className="min-h-screen bg-gray-50">
        <Header />
        
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {/* 헤더 */}
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-gray-900">회의록</h1>
            <p className="mt-2 text-gray-600">
              회의 내용과 결정사항을 기록하고 관리합니다.
            </p>
          </div>

          {/* 검색 및 추가 버튼 */}
          <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
            <div className="flex flex-col sm:flex-row gap-4 items-center justify-between">
              <div className="flex-1 max-w-md">
                <input
                  type="text"
                  placeholder="장소, 작성자, 내용, 참석자로 검색... (쉼표/스페이스로 다중 검색)"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
              <button
                onClick={handleCreateMinutes}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
              >
                <Plus size={20} />
                회의록 작성
              </button>
            </div>
          </div>

          {/* 회의록 목록 */}
          <div className="bg-white rounded-lg shadow-sm overflow-hidden">
            {filteredMinutes.length === 0 ? (
              <div className="text-center py-12">
                <FileText size={48} className="mx-auto text-gray-400 mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">
                  {searchTerm ? '검색 결과가 없습니다' : '회의록이 없습니다'}
                </h3>
                <p className="text-gray-500">
                  {searchTerm ? '다른 검색어를 시도해보세요' : '첫 번째 회의록을 작성해보세요'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-gray-200">
                {filteredMinutes.map((minutes) => (
                  <div
                    key={minutes.id}
                    className="p-6 hover:bg-gray-50 transition-colors cursor-pointer"
                    onClick={() => handleViewMinutes(minutes)}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-4 mb-3">
                          <h3 className="text-lg font-semibold text-gray-900">
                            {minutes.location}
                          </h3>
                          <div className="flex items-center gap-2 text-sm text-gray-500">
                            <Calendar size={16} />
                            {minutes.meeting_date}
                          </div>
                        </div>
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-2">
                          <div className="flex items-center gap-2 text-sm text-gray-600">
                            <span>{minutes.location}</span>
                          </div>
                        </div>

                        {/* 참석자 이름 표시 */}
                        {minutes.attendees && minutes.attendees.length > 0 && (
                          <div className="flex flex-wrap gap-2 mb-4">
                            {minutes.attendees.map((name, idx) => (
                              <span
                                key={`${minutes.id}-att-${idx}`}
                                className="px-2 py-1 text-xs bg-blue-50 text-blue-700 rounded-full"
                              >
                                {name}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="text-sm text-gray-600 mb-3">
                          <p className="line-clamp-2">{minutes.content}</p>
                        </div>

                        <div className="flex items-center gap-2 text-xs text-gray-500">
                          <span>작성자: {minutes.writer}</span>
                          <span>•</span>
                          <span>{new Date(minutes.created_at).toLocaleDateString('ko-KR')}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 ml-4">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownloadMinutes(minutes);
                          }}
                          className="flex items-center gap-1 px-3 py-1.5 bg-blue-500 text-white hover:bg-blue-600 rounded-lg transition-colors shadow-sm"
                        >
                          다운로드
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 회의록 모달 */}
        <MeetingMinutesModal
          isOpen={showModal}
          onClose={() => {
            setShowModal(false);
            setSelectedMinutes(null);
          }}
          onSave={loadMeetingMinutes}
          initialData={selectedMinutes}
          canEdit={selectedMinutes ? selectedMinutes.writer === user?.name : true}
        />
      </div>
    </ThemeWrapper>
    </MaintenanceGuard>
  );
}
