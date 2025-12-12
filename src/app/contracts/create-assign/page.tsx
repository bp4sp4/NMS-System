"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { FileText, Upload, ArrowLeft, Users as UsersIcon, Check } from "lucide-react";
import UserSelector from "@/components/UserSelector";
import { isAdmin } from "@/lib/contractPermissions";
import styles from "./page.module.css";

interface Template {
  id: string;
  name: string;
  description: string;
  content: string;
  variables: string[];
  created_at: string;
  isUploadedTemplate?: boolean;
  pdf_data?: string;
  form_data?: any;
}

export default function CreateAssignPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedTemplates, setSelectedTemplates] = useState<Template[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [contractTitles, setContractTitles] = useState<{ [templateId: string]: string }>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<"template" | "users" | "confirm">("template");

  useEffect(() => {
    if (user && !isLoading) {
      // 권한 체크
      if (!isAdmin(user)) {
        router.push("/contracts");
        return;
      }
      loadTemplates();
    }
  }, [user, isLoading, router]);

  const loadTemplates = async () => {
    try {
      setLoading(true);
      const response = await fetch("/api/contract-templates");
      if (response.ok) {
        const data = await response.json();
        setTemplates(data.templates || []);
      } else {
        setError("템플릿을 불러올 수 없습니다.");
      }
    } catch (error) {
      logger.error("템플릿 로드 오류:", error);
      setError("템플릿을 불러오는 중 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const handleTemplateToggle = (template: Template) => {
    setSelectedTemplates((prev) => {
      const isSelected = prev.some((t) => t.id === template.id);
      if (isSelected) {
        // 선택 해제
        const newTitles = { ...contractTitles };
        delete newTitles[template.id];
        setContractTitles(newTitles);
        return prev.filter((t) => t.id !== template.id);
      } else {
        // 선택 추가
        setContractTitles((prev) => ({
          ...prev,
          [template.id]: template.name,
        }));
        return [...prev, template];
      }
    });
  };

  const handleSelectAllTemplates = () => {
    if (selectedTemplates.length === templates.length) {
      // 전체 해제
      setSelectedTemplates([]);
      setContractTitles({});
    } else {
      // 전체 선택
      const titles: { [key: string]: string } = {};
      templates.forEach((t) => {
        titles[t.id] = t.name;
      });
      setSelectedTemplates([...templates]);
      setContractTitles(titles);
    }
  };

  const handleBack = () => {
    if (step === "users") {
      setStep("template");
      setSelectedUserIds([]);
    } else if (step === "confirm") {
      setStep("users");
    }
  };

  const handleNext = () => {
    if (step === "template") {
      if (selectedTemplates.length === 0) {
        setError("최소 1개의 템플릿을 선택해주세요.");
        return;
      }
      setStep("users");
    } else if (step === "users") {
      if (selectedUserIds.length === 0) {
        setError("최소 1명의 사용자를 선택해주세요.");
        return;
      }
      setStep("confirm");
    }
  };

  const handleAssign = async () => {
    if (selectedTemplates.length === 0 || selectedUserIds.length === 0) {
      setError("템플릿과 사용자를 모두 선택해주세요.");
      return;
    }

    // 모든 템플릿의 제목이 입력되었는지 확인
    for (const template of selectedTemplates) {
      const title = contractTitles[template.id];
      if (!title || !title.trim()) {
        setError(`"${template.name}" 템플릿의 계약서 제목을 입력해주세요.`);
        return;
      }
    }

    try {
      setLoading(true);
      setError(null);

      // 각 템플릿마다 계약서 생성 및 할당
      let totalContracts = 0;
      const errors: string[] = [];

      for (const template of selectedTemplates) {
        try {
          const response = await fetch("/api/contracts/assign", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              template_id: template.id,
              user_ids: selectedUserIds,
              title: contractTitles[template.id],
            }),
          });

          if (!response.ok) {
            const errorData = await response.json();
            errors.push(`${template.name}: ${errorData.error || "할당 실패"}`);
            continue;
          }

          const data = await response.json();
          totalContracts += data.contracts?.length || 0;
        } catch (err) {
          errors.push(`${template.name}: ${err instanceof Error ? err.message : "할당 실패"}`);
        }
      }

      if (errors.length > 0) {
        setError(`일부 계약서 할당에 실패했습니다:\n${errors.join("\n")}`);
      } else {
        alert(
          `${selectedTemplates.length}개의 템플릿에서 총 ${totalContracts}개의 계약서가 생성되어 할당되었습니다.`
        );
        router.push("/contracts/admin");
      }
    } catch (err) {
      logger.error("계약서 할당 오류:", err);
      setError(err instanceof Error ? err.message : "계약서 할당 중 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  };

  if (isLoading || !user) {
    return (
      <div className={styles.loading}>
        <div className={styles.spinner}></div>
        <p>로딩 중...</p>
      </div>
    );
  }

  if (!isAdmin(user)) {
    return (
      <div className={styles.container}>
        <Header />
        <div className={styles.content}>
          <div className={styles.errorAlert}>
            <p>권한이 없습니다. 관리자만 접근할 수 있습니다.</p>
            <button onClick={() => router.push("/contracts")}>목록으로 돌아가기</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <Header />
      <div className={styles.content}>
        <div className={styles.header}>
          <div className={styles.headerTop}>
            <button className={styles.backBtn} onClick={() => router.push("/contracts")}>
              <ArrowLeft size={16} />
              목록으로
            </button>
            <h1 className={styles.title}>전자계약 생성 및 할당</h1>
          </div>
          <p className={styles.subtitle}>
            템플릿을 선택하고 사용자에게 할당하세요
          </p>
        </div>

        {/* 진행 단계 표시 */}
        <div className={styles.steps}>
          <div className={`${styles.step} ${step === "template" ? styles.active : (step === "users" || step === "confirm") ? styles.completed : ""}`}>
            <div className={styles.stepNumber}>1</div>
            <div className={styles.stepLabel}>템플릿 선택</div>
          </div>
          <div className={styles.stepConnector}></div>
          <div className={`${styles.step} ${step === "users" ? styles.active : step === "confirm" ? styles.completed : ""}`}>
            <div className={styles.stepNumber}>2</div>
            <div className={styles.stepLabel}>사용자 선택</div>
          </div>
          <div className={styles.stepConnector}></div>
          <div className={`${styles.step} ${step === "confirm" ? styles.active : ""}`}>
            <div className={styles.stepNumber}>3</div>
            <div className={styles.stepLabel}>확인 및 생성</div>
          </div>
        </div>

        {error && (
          <div className={styles.errorAlert}>
            <p>{error}</p>
            <button onClick={() => setError(null)}>×</button>
          </div>
        )}

        {/* 단계별 컨텐츠 */}
        {step === "template" && (
          <div className={styles.stepContent}>
            <div className={styles.templateSelectionHeader}>
              <h2 className={styles.sectionTitle}>템플릿 선택</h2>
              {templates.length > 0 && (
                <button
                  type="button"
                  className={styles.selectAllBtn}
                  onClick={handleSelectAllTemplates}
                >
                  {selectedTemplates.length === templates.length ? "전체 해제" : "전체 선택"}
                </button>
              )}
            </div>
            {loading ? (
              <div className={styles.loading}>템플릿을 불러오는 중...</div>
            ) : templates.length === 0 ? (
              <div className={styles.emptyState}>
                <FileText size={48} className={styles.emptyIcon} />
                <h3>사용 가능한 템플릿이 없습니다</h3>
                <p>관리자에게 문의하여 템플릿을 생성해주세요.</p>
              </div>
            ) : (
              <>
                {selectedTemplates.length > 0 && (
                  <div className={styles.selectedCount}>
                    {selectedTemplates.length}개 템플릿 선택됨
                  </div>
                )}
                <div className={styles.templatesGrid}>
                  {templates.map((template) => {
                    const isSelected = selectedTemplates.some((t) => t.id === template.id);
                    return (
                      <div
                        key={template.id}
                        className={`${styles.templateCard} ${isSelected ? styles.selected : ""}`}
                        onClick={() => handleTemplateToggle(template)}
                      >
                        <div className={styles.templateCheckbox}>
                          {isSelected && <Check size={20} />}
                        </div>
                        <div className={styles.templateIcon}>
                          {template.isUploadedTemplate ? (
                            <Upload size={32} />
                          ) : (
                            <FileText size={32} />
                          )}
                        </div>
                        <h3 className={styles.templateName}>{template.name}</h3>
                        <p className={styles.templateDescription}>
                          {template.description || "설명이 없습니다."}
                        </p>
                        <div className={styles.templateInfo}>
                          <span className={styles.templateVariables}>
                            {template.isUploadedTemplate
                              ? `${template.form_data?.annotations?.length || 0}개 입력 필드`
                              : `${template.variables?.length || 0}개 필드`}
                          </span>
                          <span className={styles.templateDate}>
                            {new Date(template.created_at).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className={styles.actions}>
                  <button
                    className={styles.primaryBtn}
                    onClick={handleNext}
                    disabled={selectedTemplates.length === 0}
                  >
                    다음 ({selectedTemplates.length}개 선택됨)
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {step === "users" && selectedTemplates.length > 0 && (
          <div className={styles.stepContent}>
            <div className={styles.selectedTemplateInfo}>
              <h2 className={styles.sectionTitle}>선택된 템플릿 ({selectedTemplates.length}개)</h2>
              <div className={styles.selectedTemplatesList}>
                {selectedTemplates.map((template) => (
                  <div key={template.id} className={styles.templateCard}>
                    <div className={styles.templateIcon}>
                      {template.isUploadedTemplate ? (
                        <Upload size={24} />
                      ) : (
                        <FileText size={24} />
                      )}
                    </div>
                    <h3 className={styles.templateName}>{template.name}</h3>
                    <p className={styles.templateDescription}>
                      {template.description || "설명이 없습니다."}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className={styles.userSelectionSection}>
              <h2 className={styles.sectionTitle}>사용자 선택</h2>
              <UserSelector
                selectedUserIds={selectedUserIds}
                onSelectionChange={setSelectedUserIds}
                multiSelect={true}
              />
            </div>

            <div className={styles.actions}>
              <button className={styles.secondaryBtn} onClick={handleBack}>
                이전
              </button>
              <button
                className={styles.primaryBtn}
                onClick={handleNext}
                disabled={selectedUserIds.length === 0}
              >
                다음
              </button>
            </div>
          </div>
        )}

        {step === "confirm" && selectedTemplates.length > 0 && (
          <div className={styles.stepContent}>
            <h2 className={styles.sectionTitle}>확인 및 생성</h2>

            <div className={styles.confirmSection}>
              {selectedTemplates.map((template) => (
                <div key={template.id} className={styles.confirmItem}>
                  <label className={styles.confirmLabel}>
                    {template.name} - 계약서 제목
                  </label>
                  <input
                    type="text"
                    value={contractTitles[template.id] || ""}
                    onChange={(e) =>
                      setContractTitles((prev) => ({
                        ...prev,
                        [template.id]: e.target.value,
                      }))
                    }
                    className={styles.titleInput}
                    placeholder={`${template.name} 계약서 제목을 입력하세요`}
                  />
                </div>
              ))}

              <div className={styles.confirmItem}>
                <label className={styles.confirmLabel}>선택된 템플릿 ({selectedTemplates.length}개)</label>
                <div className={styles.selectedTemplatesList}>
                  {selectedTemplates.map((template) => (
                    <div key={template.id} className={styles.templateCard}>
                      <div className={styles.templateIcon}>
                        {template.isUploadedTemplate ? (
                          <Upload size={24} />
                        ) : (
                          <FileText size={24} />
                        )}
                      </div>
                      <h3 className={styles.templateName}>{template.name}</h3>
                    </div>
                  ))}
                </div>
              </div>

              <div className={styles.confirmItem}>
                <label className={styles.confirmLabel}>할당할 사용자</label>
                <div className={styles.selectedUsersList}>
                  {selectedUserIds.length > 0 ? (
                    <div className={styles.userCount}>
                      <UsersIcon size={20} />
                      <span>{selectedUserIds.length}명 선택됨</span>
                    </div>
                  ) : (
                    <p className={styles.noUsers}>사용자가 선택되지 않았습니다.</p>
                  )}
                </div>
              </div>
            </div>

            <div className={styles.actions}>
              <button className={styles.secondaryBtn} onClick={handleBack}>
                이전
              </button>
              <button
                className={styles.primaryBtn}
                onClick={handleAssign}
                disabled={
                  loading ||
                  selectedTemplates.length === 0 ||
                  selectedUserIds.length === 0 ||
                  selectedTemplates.some(
                    (t) => !contractTitles[t.id] || !contractTitles[t.id].trim()
                  )
                }
              >
                {loading
                  ? "생성 중..."
                  : `${selectedTemplates.length}개 템플릿으로 계약서 생성 및 할당`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}


