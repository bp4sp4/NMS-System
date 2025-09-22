"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { X, Search, Folder, FileText, Star, Plus } from "lucide-react";
import styles from "./ApprovalFormSelectModal.module.css";
import type {
  FormTemplate,
  FormField,
  ApprovalFlow,
  ApprovalStep,
} from "@/types/approval";

interface ApprovalFormSelectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (template: FormTemplate) => void;
  userBranch?: string;
  userId?: string;
}

export default function ApprovalFormSelectModal({
  isOpen,
  onClose,
  onSelect,
  userBranch = "전체",
  userId,
}: ApprovalFormSelectModalProps) {
  const [templates, setTemplates] = useState<FormTemplate[]>([]);
  const [filteredTemplates, setFilteredTemplates] = useState<FormTemplate[]>(
    []
  );
  const [selectedTemplate, setSelectedTemplate] = useState<FormTemplate | null>(
    null
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(
    new Set()
  );
  const [favoriteForms, setFavoriteForms] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);

  // 부서별 필터링된 양식 로드
  useEffect(() => {
    if (isOpen) {
      loadTemplates();
      loadFavoriteForms();
    }
  }, [isOpen, userBranch]);

  // 검색어에 따른 필터링
  useEffect(() => {
    if (searchTerm.trim() === "") {
      setFilteredTemplates(templates);
    } else {
      const filtered = templates.filter(
        (template) =>
          template.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          template.category.toLowerCase().includes(searchTerm.toLowerCase()) ||
          template.description.toLowerCase().includes(searchTerm.toLowerCase())
      );
      setFilteredTemplates(filtered);
    }
  }, [searchTerm, templates]);

  const loadTemplates = async () => {
    setLoading(true);
    try {
      console.log("양식 로드 시작...");
      console.log("Supabase 인스턴스:", supabase);

      // 임시 데이터를 먼저 설정 (항상 표시되도록)
      const tempData: FormTemplate[] = [
        {
          id: "temp-1",
          name: "휴가 신청서",
          category: "휴가",
          description: "직원 휴가 신청서",
          fields: [
            {
              name: "leaveType",
              type: "select" as const,
              label: "휴가 종류",
              required: true,
              options: ["연차", "반차", "병가", "경조사", "기타"],
            },
            {
              name: "startDate",
              type: "date" as const,
              label: "시작일",
              required: true,
            },
            {
              name: "endDate",
              type: "date" as const,
              label: "종료일",
              required: true,
            },
            {
              name: "reason",
              type: "textarea" as const,
              label: "휴가 사유",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
              { step: 2, approverType: "ceo" as const, required: true },
            ],
          },
          required_attachments: [],
          is_active: true,
          sort_order: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: "temp-2",
          name: "출장 신청서",
          category: "출장",
          description: "직원 출장 신청서",
          fields: [
            {
              name: "destination",
              type: "text" as const,
              label: "출장지",
              required: true,
            },
            {
              name: "startDate",
              type: "date" as const,
              label: "출장 시작일",
              required: true,
            },
            {
              name: "endDate",
              type: "date" as const,
              label: "출장 종료일",
              required: true,
            },
            {
              name: "purpose",
              type: "textarea" as const,
              label: "출장 목적",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
              { step: 2, approverType: "ceo" as const, required: true },
            ],
          },
          required_attachments: [],
          is_active: true,
          sort_order: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: "temp-3",
          name: "경비 지출 신청서",
          category: "경비",
          description: "업무 관련 경비 지출 신청서",
          fields: [
            {
              name: "expenseType",
              type: "select" as const,
              label: "지출 유형",
              required: true,
              options: ["교통비", "식비", "숙박비", "회의비", "교육비", "기타"],
            },
            {
              name: "amount",
              type: "number" as const,
              label: "지출 금액",
              required: true,
            },
            {
              name: "expenseDate",
              type: "date" as const,
              label: "지출 일자",
              required: true,
            },
            {
              name: "description",
              type: "textarea" as const,
              label: "지출 내역",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
              {
                step: 2,
                approverType: "finance_manager" as const,
                required: true,
              },
            ],
          },
          required_attachments: ["receipt"],
          is_active: true,
          sort_order: 2,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: "temp-4",
          name: "교육 신청서",
          category: "교육",
          description: "직원 교육/연수 신청서",
          fields: [
            {
              name: "courseName",
              type: "text" as const,
              label: "교육 과정명",
              required: true,
            },
            {
              name: "institution",
              type: "text" as const,
              label: "교육 기관",
              required: true,
            },
            {
              name: "startDate",
              type: "date" as const,
              label: "교육 시작일",
              required: true,
            },
            {
              name: "endDate",
              type: "date" as const,
              label: "교육 종료일",
              required: true,
            },
            {
              name: "cost",
              type: "number" as const,
              label: "교육비",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
              { step: 2, approverType: "ceo" as const, required: true },
            ],
          },
          required_attachments: ["course_info"],
          is_active: true,
          sort_order: 3,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: "temp-5",
          name: "장비 구매 신청서",
          category: "구매",
          description: "업무용 장비 구매 신청서",
          fields: [
            {
              name: "equipmentName",
              type: "text" as const,
              label: "장비명",
              required: true,
            },
            {
              name: "specifications",
              type: "textarea" as const,
              label: "규격 및 사양",
              required: true,
            },
            {
              name: "quantity",
              type: "number" as const,
              label: "수량",
              required: true,
            },
            {
              name: "unitPrice",
              type: "number" as const,
              label: "단가",
              required: true,
            },
            {
              name: "totalAmount",
              type: "number" as const,
              label: "총 금액",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
              {
                step: 2,
                approverType: "finance_manager" as const,
                required: true,
              },
              { step: 3, approverType: "ceo" as const, required: true },
            ],
          },
          required_attachments: ["quotation"],
          is_active: true,
          sort_order: 4,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: "temp-6",
          name: "회의실 예약 신청서",
          category: "시설",
          description: "회의실 사용 예약 신청서",
          fields: [
            {
              name: "roomName",
              type: "select" as const,
              label: "회의실",
              required: true,
              options: ["대회의실", "중회의실", "소회의실", "프레젠테이션룸"],
            },
            {
              name: "date",
              type: "date" as const,
              label: "사용 날짜",
              required: true,
            },
            {
              name: "startTime",
              type: "text" as const,
              label: "시작 시간",
              required: true,
            },
            {
              name: "endTime",
              type: "text" as const,
              label: "종료 시간",
              required: true,
            },
            {
              name: "purpose",
              type: "textarea" as const,
              label: "사용 목적",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "facility_manager" as const,
                required: true,
              },
            ],
          },
          required_attachments: [],
          is_active: true,
          sort_order: 5,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: "temp-7",
          name: "근무시간 변경 신청서",
          category: "근무",
          description: "근무시간 조정 신청서",
          fields: [
            {
              name: "changeType",
              type: "select" as const,
              label: "변경 유형",
              required: true,
              options: [
                "시차출퇴근",
                "재택근무",
                "유연근무",
                "단축근무",
                "기타",
              ],
            },
            {
              name: "startDate",
              type: "date" as const,
              label: "적용 시작일",
              required: true,
            },
            {
              name: "endDate",
              type: "date" as const,
              label: "적용 종료일",
              required: true,
            },
            {
              name: "newSchedule",
              type: "textarea" as const,
              label: "변경된 근무 스케줄",
              required: true,
            },
            {
              name: "reason",
              type: "textarea" as const,
              label: "변경 사유",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
              { step: 2, approverType: "hr_manager" as const, required: true },
            ],
          },
          required_attachments: [],
          is_active: true,
          sort_order: 6,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: "temp-8",
          name: "프로젝트 승인 신청서",
          category: "프로젝트",
          description: "새 프로젝트 시작 승인 신청서",
          fields: [
            {
              name: "projectName",
              type: "text" as const,
              label: "프로젝트명",
              required: true,
            },
            {
              name: "client",
              type: "text" as const,
              label: "클라이언트",
              required: true,
            },
            {
              name: "startDate",
              type: "date" as const,
              label: "프로젝트 시작일",
              required: true,
            },
            {
              name: "endDate",
              type: "date" as const,
              label: "프로젝트 종료일",
              required: true,
            },
            {
              name: "budget",
              type: "number" as const,
              label: "프로젝트 예산",
              required: true,
            },
            {
              name: "teamMembers",
              type: "textarea" as const,
              label: "팀 구성원",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
              { step: 2, approverType: "ceo" as const, required: true },
            ],
          },
          required_attachments: ["project_proposal"],
          is_active: true,
          sort_order: 7,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      // 임시 데이터를 먼저 설정
      setTemplates(tempData);
      setFilteredTemplates(tempData);
      const categories = new Set(tempData.map((t) => t.category));
      setExpandedCategories(categories);

      // Supabase에서 데이터를 가져와서 병합 시도
      try {
        const { data: supabaseData, error: supabaseError } = await supabase
          .from("approval_form_templates")
          .select("*")
          .eq("is_active", true)
          .order("sort_order", { ascending: true });

        if (!supabaseError && supabaseData && supabaseData.length > 0) {
          console.log("Supabase 데이터 로드 성공:", supabaseData);
          // Supabase 데이터가 있으면 사용
          setTemplates(supabaseData);
          setFilteredTemplates(supabaseData);
          const supabaseCategories = new Set(
            supabaseData.map((t) => t.category)
          );
          setExpandedCategories(supabaseCategories);
        } else {
          console.log("Supabase 데이터 없음, 임시 데이터 사용:", supabaseError);
        }
      } catch (supabaseError) {
        console.log("Supabase 연결 실패, 임시 데이터 사용:", supabaseError);
      }

      return;
    } catch (error) {
      console.error("양식 템플릿 로드 오류:", error);
      console.error("에러 상세:", error);

      // 에러 발생 시에도 임시 데이터 사용
      const tempData: FormTemplate[] = [
        {
          id: "temp-1",
          name: "휴가 신청서",
          category: "휴가",
          description: "직원 휴가 신청서",
          fields: [
            {
              name: "leaveType",
              type: "select" as const,
              label: "휴가 종류",
              required: true,
              options: ["연차", "반차", "병가", "경조사", "기타"],
            },
            {
              name: "startDate",
              type: "date" as const,
              label: "시작일",
              required: true,
            },
            {
              name: "endDate",
              type: "date" as const,
              label: "종료일",
              required: true,
            },
            {
              name: "reason",
              type: "textarea" as const,
              label: "휴가 사유",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
              { step: 2, approverType: "ceo" as const, required: true },
            ],
          },
          required_attachments: [],
          is_active: true,
          sort_order: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: "temp-2",
          name: "출장 신청서",
          category: "출장",
          description: "직원 출장 신청서",
          fields: [
            {
              name: "destination",
              type: "text" as const,
              label: "출장지",
              required: true,
            },
            {
              name: "startDate",
              type: "date" as const,
              label: "출장 시작일",
              required: true,
            },
            {
              name: "endDate",
              type: "date" as const,
              label: "출장 종료일",
              required: true,
            },
            {
              name: "purpose",
              type: "textarea" as const,
              label: "출장 목적",
              required: true,
            },
          ],
          approval_flow: {
            steps: [
              {
                step: 1,
                approverType: "general_manager" as const,
                required: true,
              },
              { step: 2, approverType: "ceo" as const, required: true },
            ],
          },
          required_attachments: [],
          is_active: true,
          sort_order: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      setTemplates(tempData);
      setFilteredTemplates(tempData);
      const categories = new Set(tempData.map((t) => t.category));
      setExpandedCategories(categories);
    } finally {
      setLoading(false);
    }
  };

  const loadFavoriteForms = async () => {
    try {
      if (!userId) return;

      const { data, error } = await supabase
        .from("user_favorite_forms")
        .select("template_id")
        .eq("user_id", userId);

      if (error) throw error;

      const favoriteIds = new Set(data?.map((item) => item.template_id) || []);
      setFavoriteForms(favoriteIds);
    } catch (error) {
      console.error("즐겨찾기 로드 오류:", error);
    }
  };

  const toggleCategory = (category: string) => {
    const newExpanded = new Set(expandedCategories);
    if (newExpanded.has(category)) {
      newExpanded.delete(category);
    } else {
      newExpanded.add(category);
    }
    setExpandedCategories(newExpanded);
  };

  const toggleFavorite = async (templateId: string) => {
    try {
      if (!userId) return;

      const isFavorite = favoriteForms.has(templateId);

      if (isFavorite) {
        // 즐겨찾기 제거
        const { error } = await supabase
          .from("user_favorite_forms")
          .delete()
          .eq("user_id", userId)
          .eq("template_id", templateId);

        if (error) throw error;

        const newFavorites = new Set(favoriteForms);
        newFavorites.delete(templateId);
        setFavoriteForms(newFavorites);
      } else {
        // 즐겨찾기 추가
        const { error } = await supabase.from("user_favorite_forms").insert({
          user_id: userId,
          template_id: templateId,
        });

        if (error) throw error;

        const newFavorites = new Set(favoriteForms);
        newFavorites.add(templateId);
        setFavoriteForms(newFavorites);
      }
    } catch (error) {
      console.error("즐겨찾기 토글 오류:", error);
    }
  };

  const handleSelect = () => {
    if (selectedTemplate) {
      onSelect(selectedTemplate);
      onClose();
    }
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case "인사":
        return "👥";
      case "업무":
        return "💼";
      case "비용":
        return "💰";
      case "고객":
        return "👤";
      case "마케팅":
        return "📢";
      default:
        return "📄";
    }
  };

  const getCategoryTemplates = (category: string) => {
    return filteredTemplates.filter(
      (template) => template.category === category
    );
  };

  const categories = Array.from(
    new Set(filteredTemplates.map((t) => t.category))
  );

  if (!isOpen) return null;

  return (
    <div className={styles.modalOverlay}>
      <div className={styles.modal}>
        <div className={styles.modalHeader}>
          <h2 className={styles.modalTitle}>결재양식 선택</h2>
          <button onClick={onClose} className={styles.closeButton}>
            <X size={20} />
          </button>
        </div>

        <div className={styles.modalContent}>
          <div className={styles.leftPanel}>
            <div className={styles.searchSection}>
              <div className={styles.searchBar}>
                <input
                  type="text"
                  placeholder="양식제목"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className={styles.searchInput}
                />
                <button className={styles.searchButton}>
                  <Search size={16} />
                </button>
              </div>
              <button className={styles.addFavoriteButton}>
                <Plus size={16} />
                자주 쓰는 양식으로 추가
              </button>
            </div>

            <div className={styles.formTree}>
              <div className={styles.treeItem}>
                <div className={styles.treeHeader}>
                  <span className={styles.treeIcon}>📁</span>
                  <span className={styles.treeLabel}>양식</span>
                </div>

                {loading ? (
                  <div className={styles.loading}>양식을 불러오는 중...</div>
                ) : (
                  <div className={styles.treeContent}>
                    {categories.map((category) => {
                      const categoryTemplates = getCategoryTemplates(category);
                      const isExpanded = expandedCategories.has(category);

                      return (
                        <div key={category} className={styles.categoryGroup}>
                          <div
                            className={styles.categoryHeader}
                            onClick={() => toggleCategory(category)}
                          >
                            <span className={styles.categoryIcon}>
                              {isExpanded ? "📂" : "📁"}
                            </span>
                            <span className={styles.categoryLabel}>
                              {category}
                            </span>
                            <span className={styles.categoryCount}>
                              ({categoryTemplates.length})
                            </span>
                          </div>

                          {isExpanded && (
                            <div className={styles.templateList}>
                              {categoryTemplates.map((template) => (
                                <div
                                  key={template.id}
                                  className={`${styles.templateItem} ${
                                    selectedTemplate?.id === template.id
                                      ? styles.selected
                                      : ""
                                  }`}
                                  onClick={() => setSelectedTemplate(template)}
                                >
                                  <span className={styles.templateIcon}>
                                    <FileText size={16} />
                                  </span>
                                  <span className={styles.templateName}>
                                    {template.name}
                                  </span>
                                  <button
                                    className={`${styles.favoriteButton} ${
                                      favoriteForms.has(template.id)
                                        ? styles.favorited
                                        : ""
                                    }`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleFavorite(template.id);
                                    }}
                                  >
                                    <Star size={14} />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className={styles.rightPanel}>
            <h3 className={styles.detailTitle}>양식 미리보기</h3>
            {selectedTemplate ? (
              <div className={styles.detailContent}>
                <div className={styles.detailField}>
                  <label>제목</label>
                  <div className={styles.detailValue}>
                    {selectedTemplate.name}
                  </div>
                </div>
                <div className={styles.detailField}>
                  <label>카테고리</label>
                  <div className={styles.detailValue}>
                    {selectedTemplate.category}
                  </div>
                </div>
                <div className={styles.detailField}>
                  <label>설명</label>
                  <div className={styles.detailValue}>
                    {selectedTemplate.description}
                  </div>
                </div>

                {/* 양식 필드 미리보기 */}
                <div className={styles.detailField}>
                  <label>양식 필드</label>
                  <div className={styles.formPreview}>
                    {selectedTemplate.fields &&
                    selectedTemplate.fields.length > 0 ? (
                      selectedTemplate.fields.map((field, index) => (
                        <div key={index} className={styles.fieldPreview}>
                          <div className={styles.fieldLabel}>
                            {field.required && (
                              <span className={styles.required}>*</span>
                            )}
                            {field.label}
                          </div>
                          <div className={styles.fieldType}>
                            {field.type === "text" && "텍스트 입력"}
                            {field.type === "date" && "날짜 선택"}
                            {field.type === "number" && "숫자 입력"}
                            {field.type === "select" &&
                              `선택 (${field.options?.length || 0}개 옵션)`}
                            {field.type === "textarea" && "긴 텍스트 입력"}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className={styles.noFields}>
                        양식 필드가 없습니다.
                      </div>
                    )}
                  </div>
                </div>

                {/* 결재선 미리보기 */}
                <div className={styles.detailField}>
                  <label>결재선</label>
                  <div className={styles.approvalPreview}>
                    {selectedTemplate.approval_flow?.steps &&
                    selectedTemplate.approval_flow.steps.length > 0 ? (
                      selectedTemplate.approval_flow.steps.map(
                        (step, index) => (
                          <div key={index} className={styles.approvalStep}>
                            <span className={styles.stepNumber}>
                              {step.step}단계
                            </span>
                            <span className={styles.approverType}>
                              {step.approverType === "general_manager" &&
                                "실장"}
                              {step.approverType === "ceo" && "대표이사"}
                              {step.approverType === "direct_manager" &&
                                "직속상관"}
                              {step.approverType === "department_head" &&
                                "부서장"}
                              {step.approverType === "finance_manager" &&
                                "재무담당자"}
                              {step.approverType === "facility_manager" &&
                                "시설담당자"}
                              {step.approverType === "hr_manager" &&
                                "인사담당자"}
                            </span>
                          </div>
                        )
                      )
                    ) : (
                      <div className={styles.noApproval}>
                        결재선이 설정되지 않았습니다.
                      </div>
                    )}
                  </div>
                </div>

                {/* 필수 첨부서류 */}
                {selectedTemplate.required_attachments &&
                  selectedTemplate.required_attachments.length > 0 && (
                    <div className={styles.detailField}>
                      <label>필수 첨부서류</label>
                      <div className={styles.attachmentsList}>
                        {selectedTemplate.required_attachments.map(
                          (attachment, index) => (
                            <span key={index} className={styles.attachmentTag}>
                              {attachment}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                  )}
              </div>
            ) : (
              <div className={styles.noSelection}>
                왼쪽에서 양식을 선택해주세요.
              </div>
            )}
          </div>
        </div>

        <div className={styles.modalFooter}>
          <button
            className={styles.confirmButton}
            onClick={handleSelect}
            disabled={!selectedTemplate}
          >
            확인
          </button>
          <button className={styles.cancelButton} onClick={onClose}>
            취소
          </button>
        </div>
      </div>
    </div>
  );
}
