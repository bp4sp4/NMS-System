"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { X, Search, Folder, FileText, Star, Plus } from "lucide-react";
import styles from "./ApprovalFormSelectModal.module.css";

interface FormField {
  name: string;
  type: "text" | "date" | "number" | "select" | "textarea" | "file";
  label: string;
  required: boolean;
  options?: string[];
}

interface ApprovalStep {
  step: number;
  approverType: string;
  required: boolean;
}

interface ApprovalFlow {
  steps: ApprovalStep[];
}

interface FormTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  fields: FormField[];
  approval_flow: ApprovalFlow;
  required_attachments: string[];
  is_active: boolean;
  sort_order: number;
}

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

      // 먼저 모든 데이터를 조회해보기 (조건 없이)
      const { data: allData, error: allError } = await supabase
        .from("approval_form_templates")
        .select("*");

      console.log("모든 양식 데이터:", allData);
      console.log("모든 양식 에러:", allError);

      // 그 다음 활성화된 것만 조회
      const { data, error } = await supabase
        .from("approval_form_templates")
        .select("*")
        .eq("is_active", true)
        .order("sort_order", { ascending: true });

      console.log("활성화된 양식 데이터:", data);
      console.log("활성화된 양식 에러:", error);

      if (error) {
        console.error("Supabase 에러:", error);
        // 에러 발생 시 임시 하드코딩된 데이터 사용
        console.log("에러 발생으로 임시 데이터 사용");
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
                { step: 1, approverType: "general_manager", required: true },
                { step: 2, approverType: "ceo", required: true },
              ],
            },
            required_attachments: [],
            is_active: true,
            sort_order: 0,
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
                { step: 1, approverType: "general_manager", required: true },
                { step: 2, approverType: "ceo", required: true },
              ],
            },
            required_attachments: [],
            is_active: true,
            sort_order: 1,
          },
        ];
        setTemplates(tempData);
        setFilteredTemplates(tempData);
        const categories = new Set(tempData.map((t) => t.category));
        setExpandedCategories(categories);
        return;
      }

      // 모든 양식 표시 (필터링 제거)
      let filteredData = data || [];

      console.log("로드된 양식 템플릿:", data);
      console.log("필터링된 양식:", filteredData);
      console.log("사용자 부서:", userBranch);

      setTemplates(filteredData);
      setFilteredTemplates(filteredData);

      // 카테고리 자동 확장
      const categories = new Set(filteredData.map((t) => t.category));
      setExpandedCategories(categories);
    } catch (error) {
      console.error("양식 템플릿 로드 오류:", error);
      console.error("에러 상세:", error);
      // 에러 발생 시 빈 배열로 설정
      setTemplates([]);
      setFilteredTemplates([]);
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
            <h3 className={styles.detailTitle}>상세정보</h3>
            {selectedTemplate ? (
              <div className={styles.detailContent}>
                <div className={styles.detailField}>
                  <label>제목</label>
                  <div className={styles.detailValue}>
                    {selectedTemplate.name}
                  </div>
                </div>
                <div className={styles.detailField}>
                  <label>전사문서함</label>
                  <div className={styles.detailValue}>
                    {selectedTemplate.category}
                  </div>
                </div>
                <div className={styles.detailField}>
                  <label>보존연한</label>
                  <div className={styles.detailValue}>5년</div>
                </div>
                <div className={styles.detailField}>
                  <label>기안부서</label>
                  <select className={styles.detailSelect}>
                    <option value={userBranch}>{userBranch}</option>
                    <option value="전체">전체</option>
                  </select>
                </div>
                <div className={styles.detailField}>
                  <label>부서문서함</label>
                  <select className={styles.detailSelect}>
                    <option value="미지정">미지정</option>
                    <option value={userBranch}>{userBranch}</option>
                  </select>
                </div>
                <div className={styles.detailField}>
                  <label>설명</label>
                  <div className={styles.detailValue}>
                    {selectedTemplate.description}
                  </div>
                </div>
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
