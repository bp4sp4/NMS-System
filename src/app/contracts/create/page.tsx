"use client";

import { useState, useEffect } from "react";
import { logger } from "@/lib/logger";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import {
  getContractTemplates,
  createContract,
  getCustomersForContract,
} from "@/lib/contract";
import type {
  ContractType,
  CreateContractRequest,
  ContractFormField,
} from "@/types/contract";
import {
  ArrowLeft,
  Save,
  Send,
  User,
  Building,
  Calendar,
  DollarSign,
  FileText,
  CheckCircle,
} from "lucide-react";
import styles from "./page.module.css";

export default function CreateContractPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  const [templates, setTemplates] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<any>(null);
  const [formData, setFormData] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<any>(null);

  useEffect(() => {
    if (user) {
      loadData();
    }
  }, [user]);

  const loadData = async () => {
    setLoading(true);
    setError(null);

    try {
      // 템플릿 로드
      const templatesResult = await getContractTemplates();
      if (templatesResult.success && templatesResult.data) {
        setTemplates(templatesResult.data);
      }

      // 고객 정보 로드
      const customersResult = await getCustomersForContract();
      if (customersResult.success && customersResult.data) {
        setCustomers(customersResult.data);
      }
    } catch (error) {
      logger.error("데이터 로드 오류:", error);
      setError("데이터를 불러오는데 실패했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const handleTemplateSelect = (template: any) => {
    setSelectedTemplate(template);
    setFormData({});
    setSelectedCustomer(null);
  };

  const handleCustomerSelect = (customer: any) => {
    setSelectedCustomer(customer);

    // 고객 정보를 폼 데이터에 자동 채우기
    const customerData = {
      customer_name: customer.customer_name,
      customer_phone: customer.contact,
      customer_email: customer.email || "",
    };

    setFormData((prev) => ({
      ...prev,
      ...customerData,
    }));
  };

  const handleFieldChange = (fieldName: string, value: any) => {
    setFormData((prev) => ({
      ...prev,
      [fieldName]: value,
    }));
  };

  const validateForm = (): boolean => {
    if (!selectedTemplate) {
      setError("계약서 템플릿을 선택해주세요.");
      return false;
    }

    const fields = Array.isArray(selectedTemplate.fields)
      ? selectedTemplate.fields
      : [];

    for (const field of fields) {
      if (
        field.required &&
        (!formData[field.name] || formData[field.name] === "")
      ) {
        setError(`${field.label}을(를) 입력해주세요.`);
        return false;
      }
    }

    return true;
  };

  const handleSave = async () => {
    if (!validateForm()) return;

    setSaving(true);
    setError(null);

    try {
      const request: CreateContractRequest = {
        template_id: selectedTemplate.id,
        title: formData.contract_title || selectedTemplate.name,
        contract_type: selectedTemplate.name as ContractType,
        customer_id: selectedCustomer?.id,
        customer_name: formData.customer_name,
        customer_phone: formData.customer_phone,
        customer_email: formData.customer_email,
        contract_data: formData,
        contract_amount: parseInt(formData.contract_amount) || 0,
        contract_period_start: formData.contract_period_start,
        contract_period_end: formData.contract_period_end,
        priority: "normal",
      };

      const result = await createContract(request, user?.id);

      if (result.success) {
        alert("계약서가 임시저장되었습니다.");
        router.push("/contracts");
      } else {
        setError(result.error || "계약서 저장에 실패했습니다.");
      }
    } catch (error) {
      logger.error("계약서 저장 오류:", error);
      setError("계약서 저장 중 오류가 발생했습니다.");
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async () => {
    if (!validateForm()) return;

    setSubmitting(true);
    setError(null);

    try {
      const request: CreateContractRequest = {
        template_id: selectedTemplate.id,
        title: formData.contract_title || selectedTemplate.name,
        contract_type: selectedTemplate.name as ContractType,
        customer_id: selectedCustomer?.id,
        customer_name: formData.customer_name,
        customer_phone: formData.customer_phone,
        customer_email: formData.customer_email,
        contract_data: formData,
        contract_amount: parseInt(formData.contract_amount) || 0,
        contract_period_start: formData.contract_period_start,
        contract_period_end: formData.contract_period_end,
        priority: "normal",
      };

      const result = await createContract(request, user?.id);

      if (result.success) {
        alert("계약서가 제출되었습니다.");
        router.push("/contracts");
      } else {
        setError(result.error || "계약서 제출에 실패했습니다.");
      }
    } catch (error) {
      logger.error("계약서 제출 오류:", error);
      setError("계약서 제출 중 오류가 발생했습니다.");
    } finally {
      setSubmitting(false);
    }
  };

  const renderField = (field: ContractFormField) => {
    const value = formData[field.name] || "";

    switch (field.type) {
      case "text":
        return (
          <input
            type="text"
            value={value}
            onChange={(e) => handleFieldChange(field.name, e.target.value)}
            placeholder={field.placeholder}
            className={styles.fieldInput}
            required={field.required}
          />
        );

      case "email":
        return (
          <input
            type="email"
            value={value}
            onChange={(e) => handleFieldChange(field.name, e.target.value)}
            placeholder={field.placeholder}
            className={styles.fieldInput}
            required={field.required}
          />
        );

      case "phone":
        return (
          <input
            type="tel"
            value={value}
            onChange={(e) => handleFieldChange(field.name, e.target.value)}
            placeholder={field.placeholder}
            className={styles.fieldInput}
            required={field.required}
          />
        );

      case "number":
        return (
          <input
            type="number"
            value={value}
            onChange={(e) => handleFieldChange(field.name, e.target.value)}
            placeholder={field.placeholder}
            className={styles.fieldInput}
            required={field.required}
            min={field.validation?.min}
            max={field.validation?.max}
          />
        );

      case "date":
        return (
          <input
            type="date"
            value={value}
            onChange={(e) => handleFieldChange(field.name, e.target.value)}
            className={styles.fieldInput}
            required={field.required}
          />
        );

      case "select":
        return (
          <select
            value={value}
            onChange={(e) => handleFieldChange(field.name, e.target.value)}
            className={styles.fieldSelect}
            required={field.required}
          >
            <option value="">선택하세요</option>
            {field.options?.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        );

      case "textarea":
        return (
          <textarea
            value={value}
            onChange={(e) => handleFieldChange(field.name, e.target.value)}
            placeholder={field.placeholder}
            className={styles.fieldTextarea}
            required={field.required}
            rows={4}
          />
        );

      default:
        return (
          <input
            type="text"
            value={value}
            onChange={(e) => handleFieldChange(field.name, e.target.value)}
            placeholder={field.placeholder}
            className={styles.fieldInput}
            required={field.required}
          />
        );
    }
  };

  if (isLoading || loading) {
    return (
      <div className={styles.container}>
        <Header />
        <div className={styles.loadingContainer}>
          <div className={styles.loading}>데이터를 불러오는 중...</div>
        </div>
      </div>
    );
  }

  if (error && !selectedTemplate) {
    return (
      <div className={styles.container}>
        <Header />
        <div className={styles.errorContainer}>
          <div className={styles.error}>
            <h2>오류가 발생했습니다</h2>
            <p>{error}</p>
            <button className={styles.retryButton} onClick={loadData}>
              다시 시도
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <Header />

      <main className={styles.main}>
        <div className={styles.header}>
          <button
            className={styles.backButton}
            onClick={() => router.push("/contracts")}
          >
            <ArrowLeft size={20} />
            목록으로
          </button>
          <h1 className={styles.title}>계약서 작성</h1>
        </div>

        {error && (
          <div className={styles.errorAlert}>
            <p>{error}</p>
          </div>
        )}

        {!selectedTemplate ? (
          <div className={styles.templateSelection}>
            <h2 className={styles.sectionTitle}>계약서 템플릿 선택</h2>
            <div className={styles.templateGrid}>
              {templates.map((template) => (
                <div
                  key={template.id}
                  className={styles.templateCard}
                  onClick={() => handleTemplateSelect(template)}
                >
                  <div className={styles.templateIcon}>
                    <FileText size={32} />
                  </div>
                  <h3 className={styles.templateName}>{template.name}</h3>
                  <p className={styles.templateDescription}>
                    {template.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className={styles.formContainer}>
            <div className={styles.formHeader}>
              <h2 className={styles.formTitle}>{selectedTemplate.name}</h2>
              <p className={styles.formDescription}>
                {selectedTemplate.description}
              </p>
            </div>

            <div className={styles.formContent}>
              {/* 고객 정보 선택 */}
              <div className={styles.section}>
                <h3 className={styles.sectionTitle}>
                  <User size={20} />
                  고객 정보
                </h3>
                <div className={styles.customerSelection}>
                  <select
                    value={selectedCustomer?.id || ""}
                    onChange={(e) => {
                      const customer = customers.find(
                        (c) => c.id === e.target.value
                      );
                      handleCustomerSelect(customer || null);
                    }}
                    className={styles.customerSelect}
                  >
                    <option value="">고객을 선택하세요</option>
                    {customers.map((customer) => (
                      <option key={customer.id} value={customer.id}>
                        {customer.customer_name} ({customer.contact})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 계약서 양식 */}
              <div className={styles.section}>
                <h3 className={styles.sectionTitle}>
                  <FileText size={20} />
                  계약서 정보
                </h3>
                <div className={styles.formFields}>
                  {Array.isArray(selectedTemplate.fields) ? (
                    selectedTemplate.fields.map((field: ContractFormField) => (
                      <div key={field.name} className={styles.fieldGroup}>
                        <label className={styles.fieldLabel}>
                          {field.label}
                          {field.required && (
                            <span className={styles.required}>*</span>
                          )}
                        </label>
                        {renderField(field)}
                      </div>
                    ))
                  ) : (
                    <div className={styles.errorMessage}>
                      양식 필드 정보를 불러올 수 없습니다.
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className={styles.formActions}>
              <button
                className={styles.saveButton}
                onClick={handleSave}
                disabled={saving || submitting}
              >
                <Save size={20} />
                {saving ? "저장 중..." : "임시저장"}
              </button>
              <button
                className={styles.submitButton}
                onClick={handleSubmit}
                disabled={saving || submitting}
              >
                <Send size={20} />
                {submitting ? "제출 중..." : "제출하기"}
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
