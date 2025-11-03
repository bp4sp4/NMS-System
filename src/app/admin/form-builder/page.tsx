"use client";

import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";
import { 
  Plus, 
  Save, 
  Eye, 
  Trash2, 
  Edit, 
  FileText, 
  Type, 
  Hash, 
  Calendar, 
  CheckSquare, 
  List,
  User,
  Building,
  Clock,
  Upload,
  X,
  Copy,
  Move,
  Settings,
  Download,
  Undo,
  Redo,
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Table,
  Image,
  Link,
  Minus,
  Square
} from "lucide-react";
import styles from "./page.module.css";
import ApprovalFormRenderer from "@/components/ApprovalFormRenderer";

interface FormField {
  id: string;
  type: string;
  label: string;
  placeholder?: string;
  required?: boolean;
  options?: string[];
  validation?: {
    min?: number;
    max?: number;
    pattern?: string;
    minLength?: number;
    maxLength?: number;
  };
  style?: {
    width?: string;
    height?: string;
    fontSize?: string;
    color?: string;
    backgroundColor?: string;
    borderColor?: string;
    borderRadius?: string;
    padding?: string;
    margin?: string;
  };
  position: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  textStyle?: {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    align?: 'left' | 'center' | 'right';
    fontSize?: number;
    color?: string;
  };
  conditionalLogic?: {
    showIf?: {
      fieldId: string;
      operator: 'equals' | 'not_equals' | 'contains' | 'not_contains';
      value: string;
    };
  };
}

interface FormTemplate {
  id: string;
  name: string;
  description: string;
  content: string;
  fields: FormField[];
  layout: {
    width: number;
    height: number;
    backgroundColor: string;
  };
  created_at: string;
  updated_at: string;
  category?: string; // DB에 NOT NULL 제약 존재
  approval_flow?: any; // JSON 데이터로 저장
}

export default function AdminFormBuilderPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  // 상태 관리
  const [templates, setTemplates] = useState<FormTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // 양식 생성/편집 상태
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<FormTemplate | null>(null);
  const [templateName, setTemplateName] = useState("");
  const [templateDescription, setTemplateDescription] = useState("");
  const [formFields, setFormFields] = useState<FormField[]>([]);
  const [selectedField, setSelectedField] = useState<FormField | null>(null);
  const [draggedField, setDraggedField] = useState<string | null>(null);
  const [draggingFieldId, setDraggingFieldId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number } | null>(null);
  
  // 캔버스 상태
  const [canvasSize, setCanvasSize] = useState({ width: 800, height: 1000 });
  const [canvasBackground, setCanvasBackground] = useState("#ffffff");
  const [zoom, setZoom] = useState(1);
  
  // 미리보기 상태
  const [showPreview, setShowPreview] = useState(false);
  const [previewData, setPreviewData] = useState<{ [key: string]: string | boolean }>({});

  // 표준 Enum (필수 선택지)
  const ENUMS = {
    urgency: ["보통", "긴급"],
    expenseCategories: ["인건비", "운영비", "교육비", "장비/소모품", "기타"],
  } as const;

  // 프리셋 헬퍼들
  const insertField = (field: FormField) => {
    setFormFields(prev => [...prev, field]);
  };
  const genId = (base: string) => `${base}_${Date.now()}`;

  const insertOverviewPreset = () => {
    // 제목은 항상 추가
    insertField({
      id: genId("title"),
      type: "text",
      label: "제목",
      required: true,
      placeholder: "제목을 입력하세요",
      position: { x: 40, y: 140, width: 300, height: 40 },
    });
    // 긴급도는 이미 양식 기본에 포함되는 경우가 많으므로 중복 방지
    const hasUrgency = formFields.some(
      (f) => (f.label && String(f.label).includes("긴급도")) || String(f.id || "").includes("urgency")
    );
    if (!hasUrgency) {
      insertField({
        id: genId("urgency"),
        type: "select",
        label: "긴급도",
        required: true,
        options: [...ENUMS.urgency],
        position: { x: 40, y: 190, width: 300, height: 40 },
      });
    }
  };

  const insertPeriodPreset = () => {
    insertField({
      id: genId("period"),
      type: "dateRange",
      label: "기간",
      required: true,
      position: { x: 40, y: 240, width: 320, height: 40 },
    });
  };

  const insertContentPreset = () => {
    insertField({
      id: genId("reason"),
      type: "textarea",
      label: "신청 사유",
      required: true,
      placeholder: "사유를 간략히 작성하세요",
      position: { x: 40, y: 290, width: 400, height: 120 },
    });
  };

  const insertAttachmentsPreset = () => {
    insertField({
      id: genId("attachments_info"),
      type: "paragraph",
      label: "필수 첨부: 영수증/계좌사본 (최대 10MB)",
      required: false,
      position: { x: 40, y: 420, width: 420, height: 40 },
    } as unknown as FormField);
    insertField({
      id: genId("attachments"),
      type: "file",
      label: "첨부파일",
      required: false,
      position: { x: 40, y: 460, width: 420, height: 40 },
    });
  };

  const insertExpenseTablePreset = () => {
    // 렌더러가 지원하는 expense_table 스펙에 맞춰 저장
    const rows = ENUMS.expenseCategories.map((cat) => ({ category: cat, amount: 0, remarks: "" }));
    insertField({
      id: genId("expenses"),
      type: "expense_table" as any,
      label: "비용 내역",
      required: false,
      columns: [
        { id: "category", label: "항목", type: "text" },
        { id: "amount", label: "금액", type: "number" },
        { id: "remarks", label: "특이사항", type: "text" },
      ],
      // 렌더러가 rows 배열을 사용해 금액 합계를 계산
      position: { x: 40, y: 520, width: 520, height: 160 },
      rows,
    } as unknown as FormField);
  };

  // 필드 조합 프리셋 (복합 필드 타입)
  const insertTextWithCheckboxPreset = () => {
    const baseY = formFields.length > 0 
      ? Math.max(...formFields.map(f => f.position.y + f.position.height), 100) + 20
      : 100;
    insertField({
      id: genId("text_checkbox"),
      type: "text_with_checkbox" as any,
      label: "제목",
      required: false,
      placeholder: "제목을 입력하세요",
      position: { x: 40, y: baseY, width: 400, height: 40 },
      options: ["체크"], // 체크박스 옵션
      checkboxLabel: "체크 항목",
    } as any);
  };

  const insertTextWithSelectPreset = () => {
    const baseY = formFields.length > 0
      ? Math.max(...formFields.map(f => f.position.y + f.position.height), 100) + 20
      : 100;
    insertField({
      id: genId("text_select"),
      type: "text_with_select" as any,
      label: "제목",
      required: false,
      placeholder: "제목을 입력하세요",
      position: { x: 40, y: baseY, width: 450, height: 40 },
      options: ["옵션 1", "옵션 2", "옵션 3"], // 드롭다운 옵션
      selectLabel: "선택",
    } as any);
  };

  const insertTextWithRadioPreset = () => {
    const baseY = formFields.length > 0
      ? Math.max(...formFields.map(f => f.position.y + f.position.height), 100) + 20
      : 100;
    insertField({
      id: genId("text_radio"),
      type: "text_with_radio" as any,
      label: "제목",
      required: false,
      placeholder: "제목을 입력하세요",
      position: { x: 40, y: baseY, width: 500, height: 80 },
      options: ["옵션 1", "옵션 2", "옵션 3"], // 라디오 옵션
      radioLabel: "선택",
    } as any);
  };


  // 결재선 설정 상태
  const approverTypeOptions = [
    { value: "general_manager", label: "실장(경영지원본부)" },
    { value: "ceo", label: "대표이사" },
  ];
  const [stepCount, setStepCount] = useState<number>(1);
  const [approvalSteps, setApprovalSteps] = useState<Array<{ step: number; approverType: string; required: boolean }>>([
    { step: 1, approverType: "general_manager", required: true },
    { step: 2, approverType: "ceo", required: true },
    { step: 3, approverType: "ceo", required: true },
  ]);
  const [approvalStepCandidates, setApprovalStepCandidates] = useState<Array<string[]>>([[], [], []]);

  // 사용자 목록 - 경영지원본부, 대표이사
  const [gmUsers, setGmUsers] = useState<Array<{ id: string; name: string; position_id?: string }>>([]);
  const [ceoUsers, setCeoUsers] = useState<Array<{ id: string; name: string; position_id?: string }>>([]);
  const [userPositions, setUserPositions] = useState<Map<string, { level: number; name: string }>>(new Map());

  useEffect(() => {
    const loadUsers = async () => {
      try {
        const { data: gm, error: gmErr } = await supabase
          .from('users')
          .select('id,name,branch,position_id')
          .eq('branch', '경영지원본부');
        if (!gmErr) setGmUsers((gm || []).map(u => ({ id: u.id, name: u.name, position_id: u.position_id })));

        const { data: ceo, error: ceoErr } = await supabase
          .from('users')
          .select('id,name,branch,position_id')
          .eq('branch', '대표이사');
        if (!ceoErr) setCeoUsers((ceo || []).map(u => ({ id: u.id, name: u.name, position_id: u.position_id })));

        // 모든 사용자의 직급 정보 로드
        const allUserIds = [
          ...(gm || []).map(u => u.id),
          ...(ceo || []).map(u => u.id)
        ];
        const positionIds = [
          ...(gm || []).filter(u => u.position_id).map(u => u.position_id),
          ...(ceo || []).filter(u => u.position_id).map(u => u.position_id)
        ].filter((id, index, self) => self.indexOf(id) === index);

        if (positionIds.length > 0) {
          const { data: positions, error: posErr } = await supabase
            .from('positions')
            .select('id,level,name')
            .in('id', positionIds);
          
          if (!posErr && positions) {
            const posMap = new Map<string, { level: number; name: string }>();
            positions.forEach(p => {
              posMap.set(p.id, { level: p.level || 0, name: p.name || '' });
            });
            setUserPositions(posMap);
          }
        }
      } catch (e) {
        logger.error('승인자 후보 로드 오류:', e);
      }
    };
    loadUsers();
  }, []);

  const ensureStepLength = (count: number) => {
    setApprovalSteps(prev => {
      const next = [...prev];
      while (next.length < count) {
        next.push({ step: next.length + 1, approverType: "general_manager", required: true });
      }
      return next.slice(0, count).map((s, idx) => ({ ...s, step: idx + 1 }));
    });
    setApprovalStepCandidates(prev => {
      const next = [...prev];
      while (next.length < count) next.push([]);
      return next.slice(0, count);
    });
  };

  const toggleCandidate = (stepIdx: number, userId: string, checked: boolean) => {
    setApprovalStepCandidates(prev => {
      const updated = prev.map((c, i) => {
        if (i !== stepIdx) return c;
        const set = new Set(c);
        if (checked) set.add(userId); else set.delete(userId);
        const newCandidates = Array.from(set);
        
        // 선택된 사용자에 따라 approverType 자동 설정
        const hasGm = newCandidates.some(id => gmUsers.some(gm => gm.id === id));
        const hasCeo = newCandidates.some(id => ceoUsers.some(ceo => ceo.id === id));
        
        // 경영지원본부가 하나라도 있으면 general_manager, 아니면 ceo
        if (hasGm) {
          setApprovalSteps(prevSteps => prevSteps.map((p, i) => 
            i === stepIdx ? { ...p, approverType: "general_manager" } : p
          ));
        } else if (hasCeo) {
          setApprovalSteps(prevSteps => prevSteps.map((p, i) => 
            i === stepIdx ? { ...p, approverType: "ceo" } : p
          ));
        }
        
        return newCandidates;
      });
      return updated;
    });
  };

  const canvasRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isLoading && (!user || (!user.is_admin && !user.is_super_admin))) {
      router.push("/");
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    loadTemplates();
  }, []);

  // 템플릿 목록 로드
  const loadTemplates = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from("approval_form_templates")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        logger.error('템플릿 로드 오류:', error);
        setError('템플릿을 불러오는 중 오류가 발생했습니다.');
        return;
      }

      setTemplates(data || []);
    } catch (error) {
      logger.error('템플릿 로드 오류:', error);
      setError('템플릿을 불러오는 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  // 필드 타입 정의 (React Form Builder 2 스타일)
  const fieldTypes = [
    // 기본 항목
    { type: "paragraph", label: "본문 내용", icon: FileText, category: "기본" },
    { type: "text", label: "텍스트", icon: Type, category: "기본" },
    { type: "textarea", label: "멀티텍스트", icon: FileText, category: "기본" },
    { type: "date", label: "날짜", icon: Calendar, category: "선택" },
    { type: "select", label: "드롭박스", icon: List, category: "선택" },
    { type: "checkbox", label: "체크박스", icon: CheckSquare, category: "선택" },
    { type: "radio", label: "라디오버튼", icon: CheckSquare, category: "선택" },
    { type: "user", label: "사용자선택", icon: User, category: "고급" },
    { type: "department", label: "부서선택", icon: Building, category: "고급" },
    { type: "table", label: "표", icon: Table, category: "고급" },
    { type: "divider", label: "구분선", icon: Minus, category: "고급" },
    { type: "spacer", label: "여백", icon: Square, category: "고급" },
  ];

  // 필드 드래그 시작
  const handleDragStart = (e: React.DragEvent, fieldType: string) => {
    setDraggedField(fieldType);
    e.dataTransfer.effectAllowed = "copy";
  };

  // 캔버스에 필드 드롭
  const handleCanvasDrop = (e: React.DragEvent) => {
    e.preventDefault();
    
    if (!draggedField || !canvasRef.current) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left) / zoom;
    const y = (e.clientY - rect.top) / zoom;

    const baseField: Partial<FormField> = {
      id: `field_${Date.now()}`,
      type: draggedField,
      label: `${draggedField} 필드`,
      placeholder: `${draggedField} 입력`,
      required: false,
      position: {
        x: Math.max(0, x - 50),
        y: Math.max(0, y - 20),
        width: 200,
        height: 40,
      },
    };

    // 테이블 타입인 경우 기본 컬럼 설정
    if (draggedField === "table") {
      (baseField as any).columns = [
        { id: 'col1', label: '컬럼 1' },
        { id: 'col2', label: '컬럼 2' },
        { id: 'col3', label: '컬럼 3' },
      ];
      (baseField as any).rows = 3;
      if (baseField.position) {
        baseField.position.width = 400;
        baseField.position.height = 150;
      }
    }

    setFormFields(prev => [...prev, baseField as FormField]);
    setDraggedField(null);
  };

  // 캔버스 내 필드 드래그 시작
  const handleFieldMouseDown = (
    e: React.MouseEvent<HTMLDivElement>,
    field: FormField
  ) => {
    if (!canvasRef.current) return;
    e.stopPropagation();
    const rect = canvasRef.current.getBoundingClientRect();
    const mouseX = (e.clientX - rect.left) / zoom;
    const mouseY = (e.clientY - rect.top) / zoom;
    setDraggingFieldId(field.id);
    setSelectedField(field);
    setDragOffset({
      x: mouseX - field.position.x,
      y: mouseY - field.position.y,
    });
  };

  // 전역 드래그 이동
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!draggingFieldId || !canvasRef.current || !dragOffset) return;
      const rect = canvasRef.current.getBoundingClientRect();
      const mouseX = (e.clientX - rect.left) / zoom;
      const mouseY = (e.clientY - rect.top) / zoom;
      const newX = Math.max(0, mouseX - dragOffset.x);
      const newY = Math.max(0, mouseY - dragOffset.y);
      setFormFields((prev) =>
        prev.map((f) =>
          f.id === draggingFieldId
            ? {
                ...f,
                position: { ...f.position, x: newX, y: newY },
              }
            : f
        )
      );
    };

    const handleMouseUp = () => {
      setDraggingFieldId(null);
      setDragOffset(null);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [draggingFieldId, dragOffset, zoom]);

  // 필드 선택
  const handleFieldSelect = (field: FormField) => {
    setSelectedField(field);
  };

  // 필드 속성 업데이트
  const handleFieldUpdate = (fieldId: string, updates: Partial<FormField>) => {
    setFormFields(prev => 
      prev.map(field => 
        field.id === fieldId ? { ...field, ...updates } : field
      )
    );
    
    if (selectedField?.id === fieldId) {
      setSelectedField({ ...selectedField, ...updates });
    }
  };

  // 필드 삭제
  const handleFieldDelete = (fieldId: string) => {
    setFormFields(prev => prev.filter(field => field.id !== fieldId));
    if (selectedField?.id === fieldId) {
      setSelectedField(null);
    }
  };

  // 필드 복사
  const handleFieldCopy = (field: FormField) => {
    const newField: FormField = {
      ...field,
      id: `field_${Date.now()}`,
      position: {
        ...field.position,
        x: field.position.x + 20,
        y: field.position.y + 20,
      },
    };
    setFormFields(prev => [...prev, newField]);
  };

  // 템플릿 저장
  const handleSaveTemplate = async () => {
    if (!templateName.trim()) {
      alert("템플릿 이름을 입력해주세요.");
      return;
    }

    if (stepCount < 1 || stepCount > 3) {
      alert("결재 단계 수는 1~3 범위여야 합니다.");
      return;
    }

    try {
      const templateData = {
        name: templateName,
        description: templateDescription,
        fields: formFields,
        layout: {
          width: canvasSize.width,
          height: canvasSize.height,
          backgroundColor: canvasBackground,
        },
      };

      // 결재 흐름 구성
      ensureStepLength(stepCount);
      const stepsToSave = approvalSteps.slice(0, stepCount).map((s, idx) => ({
        step: idx + 1,
        approverType: s.approverType,
        required: s.required,
      }));

      // 후보 자동 보완: 사용자가 직접 선택하지 않았으면 approverType에 맞게 기본 후보 채우기
      const baseCandidates = approvalStepCandidates.slice(0, stepCount).map((arr) => Array.isArray(arr) ? arr : []);
      console.log("[FormBuilder] 저장 시 approvalStepCandidates:", approvalStepCandidates);
      console.log("[FormBuilder] 저장 시 baseCandidates:", baseCandidates);
      
      const filledCandidates = baseCandidates.map((arr, idx) => {
        if (arr.length > 0) {
          console.log(`[FormBuilder] 단계 ${idx + 1}: 사용자가 선택한 후보 사용`, arr);
          return arr;
        }
        const step = stepsToSave[idx];
        const defaultCandidates = step.approverType === 'general_manager' 
          ? gmUsers.map(u => u.id)
          : step.approverType === 'ceo'
          ? ceoUsers.map(u => u.id)
          : [];
        console.log(`[FormBuilder] 단계 ${idx + 1}: 기본 후보 사용 (${step.approverType})`, defaultCandidates);
        return defaultCandidates;
      });

      console.log("[FormBuilder] 최종 filledCandidates:", filledCandidates);

      const approvalFlowToSave = {
        steps: stepsToSave,
        min_steps: stepCount,
        max_steps: stepCount,
        candidates: filledCandidates,
      };
      
      console.log("[FormBuilder] 저장할 approval_flow:", approvalFlowToSave);

      // 항상 새로운 approval_flow를 사용 (편집 시에도 사용자가 설정한 값으로 업데이트)
      const 기본결재흐름 = approvalFlowToSave;

      if (editingTemplate) {
        // 수정
        const { error } = await supabase
          .from("approval_form_templates")
          .update({
            name: templateData.name,
            description: templateData.description,
            content: JSON.stringify(templateData),
            fields: JSON.stringify(formFields),
            category: editingTemplate.category || "general",
            approval_flow: JSON.stringify(기본결재흐름),
            updated_at: new Date().toISOString(),
          })
          .eq("id", editingTemplate.id);

        if (error) throw error;
        alert("템플릿이 수정되었습니다.");
      } else {
        // 생성
        const { error } = await supabase
          .from("approval_form_templates")
          .insert({
            name: templateData.name,
            description: templateData.description,
            content: JSON.stringify(templateData),
            fields: JSON.stringify(formFields),
            category: "general",
            approval_flow: JSON.stringify(기본결재흐름),
            is_active: true,
          });

        if (error) throw error;
        alert("템플릿이 생성되었습니다.");
      }

      setShowCreateModal(false);
      resetForm();
      loadTemplates();
    } catch (error) {
      logger.error("템플릿 저장 오류:", error);
      alert("템플릿 저장 중 오류가 발생했습니다.");
    }
  };

  // 템플릿 편집
  const handleEditTemplate = (template: FormTemplate) => {
    setEditingTemplate(template);
    setTemplateName(template.name);
    setTemplateDescription(template.description);
    
    try {
      const templateData = JSON.parse(template.content || "{}");
      setFormFields(templateData.fields || []);
      setCanvasSize(templateData.layout?.width ? { width: templateData.layout.width, height: templateData.layout.height } : { width: 800, height: 1000 });
      setCanvasBackground(templateData.layout?.backgroundColor || "#ffffff");

      // 결재선 설정 로드
      if (template.approval_flow) {
        const flow = typeof template.approval_flow === 'string' 
          ? JSON.parse(template.approval_flow) 
          : template.approval_flow;
        setStepCount(flow.steps?.length || 1);
        setApprovalSteps(flow.steps || [
          { step: 1, approverType: "general_manager", required: true },
          { step: 2, approverType: "ceo", required: true },
          { step: 3, approverType: "ceo", required: true },
        ]);
        if (flow.candidates && Array.isArray(flow.candidates)) {
          setApprovalStepCandidates(flow.candidates);
        }
      } else {
        setStepCount(1);
        setApprovalSteps([
          { step: 1, approverType: "general_manager", required: true },
          { step: 2, approverType: "ceo", required: true },
          { step: 3, approverType: "ceo", required: true },
        ]);
        setApprovalStepCandidates([[], [], []]);
      }

    } catch (error) {
      logger.error("템플릿 데이터 파싱 오류:", error);
      setFormFields([]);
    }
    
    setShowCreateModal(true);
  };

  // 템플릿 삭제
  const handleDeleteTemplate = async (templateId: string) => {
    if (!confirm("정말로 이 템플릿을 삭제하시겠습니까?")) return;

    try {
      const { error } = await supabase
        .from("approval_form_templates")
        .delete()
        .eq("id", templateId);

      if (error) throw error;
      alert("템플릿이 삭제되었습니다.");
      loadTemplates();
    } catch (error) {
      logger.error("템플릿 삭제 오류:", error);
      alert("템플릿 삭제 중 오류가 발생했습니다.");
    }
  };

  // 폼 초기화
  const resetForm = () => {
    setTemplateName("");
    setTemplateDescription("");
    setFormFields([]);
    setSelectedField(null);
    setCanvasSize({ width: 800, height: 1000 });
    setCanvasBackground("#ffffff");
    setEditingTemplate(null);
    setStepCount(1);
    setApprovalSteps([
      { step: 1, approverType: "general_manager", required: true },
      { step: 2, approverType: "ceo", required: true },
      { step: 3, approverType: "ceo", required: true },
    ]);
    setApprovalStepCandidates([[], [], []]);
  };

  // 필드별 실제 컴포넌트 렌더링
  const renderFieldComponent = (field: FormField) => {
    const fieldName = field.id;
    const previewValue = previewData[fieldName] || "";

    switch (field.type) {
      case "header":
        return (
          <h3 className="text-lg font-bold text-gray-900">{field.label}</h3>
        );
      
      case "paragraph":
        return (
          <p className="text-sm text-gray-600">{field.label}</p>
        );

      case "text":
        return (
          <input
            type="text"
            value={typeof previewValue === 'string' ? previewValue : ''}
            onChange={(e) => setPreviewData(prev => ({ ...prev, [fieldName]: e.target.value }))}
            placeholder={field.placeholder || "입력하세요"}
            className="w-full px-2 py-1 text-sm border border-gray-300 rounded"
          />
        );

      case "text_with_checkbox":
        const checkboxValue = previewData[`${fieldName}_checkbox`] === true || previewData[`${fieldName}_checkbox`] === "true";
        return (
          <div className="flex items-center gap-2 w-full">
            <input
              type="text"
              value={typeof previewValue === 'string' ? previewValue : ''}
              onChange={(e) => setPreviewData(prev => ({ ...prev, [fieldName]: e.target.value }))}
              placeholder={field.placeholder || "입력하세요"}
              className="flex-1 px-2 py-1 text-sm border border-gray-300 rounded"
            />
            <div className="flex items-center gap-1 whitespace-nowrap">
              <input
                type="checkbox"
                checked={checkboxValue}
                onChange={(e) => setPreviewData(prev => ({ ...prev, [`${fieldName}_checkbox`]: e.target.checked }))}
                className="rounded border-gray-300"
              />
              <span className="text-sm text-gray-700">{(field as any).checkboxLabel || "체크"}</span>
            </div>
          </div>
        );

      case "text_with_select":
        const selectValue = previewData[`${fieldName}_select`] || "";
        return (
          <div className="flex items-center gap-2 w-full">
            <input
              type="text"
              value={typeof previewValue === 'string' ? previewValue : ''}
              onChange={(e) => setPreviewData(prev => ({ ...prev, [fieldName]: e.target.value }))}
              placeholder={field.placeholder || "입력하세요"}
              className="flex-1 px-2 py-1 text-sm border border-gray-300 rounded"
            />
            <select
              value={typeof selectValue === 'string' ? selectValue : ''}
              onChange={(e) => setPreviewData(prev => ({ ...prev, [`${fieldName}_select`]: e.target.value }))}
              className="px-2 py-1 text-sm border border-gray-300 rounded whitespace-nowrap"
            >
              <option value="">{(field as any).selectLabel || "선택"}</option>
              {field.options?.map((option, index) => (
                <option key={index} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
        );

      case "text_with_radio":
        const textRadioValue = previewData[`${fieldName}_radio`] || "";
        return (
          <div className="w-full">
            <div className="flex items-center gap-2 mb-2">
              <input
                type="text"
                value={typeof previewValue === 'string' ? previewValue : ''}
                onChange={(e) => setPreviewData(prev => ({ ...prev, [fieldName]: e.target.value }))}
                placeholder={field.placeholder || "입력하세요"}
                className="flex-1 px-2 py-1 text-sm border border-gray-300 rounded"
              />
            </div>
            <div className="flex items-center gap-4">
              <span className="text-xs text-gray-600 whitespace-nowrap">{(field as any).radioLabel || "선택"}:</span>
              <div className="flex gap-3">
                {field.options?.map((option, index) => (
                  <label key={index} className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="radio"
                      name={`${fieldName}_radio`}
                      value={option}
                      checked={typeof textRadioValue === 'string' && textRadioValue === option}
                      onChange={(e) => setPreviewData(prev => ({ ...prev, [`${fieldName}_radio`]: e.target.value }))}
                      className="border-gray-300"
                    />
                    <span className="text-sm text-gray-700">{option}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        );

      case "textarea":
        return (
          <textarea
            value={typeof previewValue === 'string' ? previewValue : ''}
            onChange={(e) => setPreviewData(prev => ({ ...prev, [fieldName]: e.target.value }))}
            placeholder={field.placeholder || "입력하세요"}
            rows={3}
            className="w-full px-2 py-1 text-sm border border-gray-300 rounded resize-none"
          />
        );

      case "date":
        return (
          <input
            type="date"
            value={typeof previewValue === 'string' ? previewValue : ''}
            onChange={(e) => setPreviewData(prev => ({ ...prev, [fieldName]: e.target.value }))}
            className="w-full px-2 py-1 text-sm border border-gray-300 rounded"
          />
        );

      case "number":
        return (
          <input
            type="number"
            value={typeof previewValue === 'string' ? previewValue : ''}
            onChange={(e) => setPreviewData(prev => ({ ...prev, [fieldName]: e.target.value }))}
            placeholder={field.placeholder || "숫자 입력"}
            className="w-full px-2 py-1 text-sm border border-gray-300 rounded"
          />
        );

      case "currency":
        return (
          <input
            type="number"
            value={typeof previewValue === 'string' ? previewValue : ''}
            onChange={(e) => setPreviewData(prev => ({ ...prev, [fieldName]: e.target.value }))}
            placeholder={field.placeholder || "금액 입력"}
            className="w-full px-2 py-1 text-sm border border-gray-300 rounded"
          />
        );

      case "time":
        return (
          <input
            type="time"
            value={typeof previewValue === 'string' ? previewValue : ''}
            onChange={(e) => setPreviewData(prev => ({ ...prev, [fieldName]: e.target.value }))}
            className="w-full px-2 py-1 text-sm border border-gray-300 rounded"
          />
        );

      case "select":
        return (
          <select
            value={typeof previewValue === 'string' ? previewValue : ''}
            onChange={(e) => setPreviewData(prev => ({ ...prev, [fieldName]: e.target.value }))}
            className="w-full px-2 py-1 text-sm border border-gray-300 rounded"
          >
            <option value="">선택</option>
            {field.options?.map((option, index) => (
              <option key={index} value={option}>
                {option}
              </option>
            ))}
          </select>
        );

      case "checkbox":
        const isChecked = previewValue === true || previewValue === "true";
        return (
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={isChecked}
              onChange={(e) => setPreviewData(prev => ({ ...prev, [fieldName]: e.target.checked }))}
              className="rounded border-gray-300"
            />
            <span className="text-sm text-gray-700">{field.label}</span>
          </div>
        );

      case "radio":
        const radioOptionValue = typeof previewValue === 'string' ? previewValue : '';
        return (
          <div className="space-y-1">
            {field.options?.map((option, index) => (
              <div key={index} className="flex items-center gap-2">
                <input
                  type="radio"
                  name={fieldName}
                  value={option}
                  checked={radioOptionValue === option}
                  onChange={(e) => setPreviewData(prev => ({ ...prev, [fieldName]: e.target.value }))}
                  className="border-gray-300"
                />
                <span className="text-sm text-gray-700">{option}</span>
              </div>
            ))}
          </div>
        );

      case "divider":
        return (
          <hr className="w-full border-t border-gray-300" />
        );

      case "spacer":
        return (
          <div className="w-full h-full bg-transparent" />
        );

      case "table":
        const tableColumns = (field as any).columns || [];
        const tableRows = (field as any).rows || 3;
        return (
          <div className="w-full">
            <table className="w-full border-collapse border border-gray-300 text-sm">
              <thead>
                <tr>
                  {tableColumns.map((col: any, colIndex: number) => (
                    <th
                      key={colIndex}
                      className="border border-gray-300 bg-gray-100 px-2 py-1 text-left font-medium"
                    >
                      {col.label || `컬럼 ${colIndex + 1}`}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: tableRows }).map((_, rowIndex) => (
                  <tr key={rowIndex}>
                    {tableColumns.map((col: any, colIndex: number) => (
                      <td
                        key={colIndex}
                        className="border border-gray-300 px-2 py-1"
                      >
                        <input
                          type="text"
                          value={typeof previewValue === 'string' ? previewValue : ''}
                          onChange={(e) => setPreviewData(prev => ({ ...prev, [`${fieldName}_${rowIndex}_${col.id || colIndex}`]: e.target.value }))}
                          placeholder="입력"
                          className="w-full px-1 py-0.5 text-xs border-none focus:outline-none"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case "expense_table":
        const expenseRows = Array.isArray((field as any).rows) ? (field as any).rows : [];
        // 합계 계산
        const calculatedExpenseTotal = expenseRows.reduce((acc: number, _row: any, idx: number) => {
          const amountValue = previewData[`${fieldName}_${idx}_amount`] || "";
          const raw = String(amountValue).replace(/,/g, "");
          const num = Number(raw || 0);
          return acc + (isNaN(num) ? 0 : num);
        }, 0);
        
        const expenseTotalValue = previewData[`${fieldName}_total`] || calculatedExpenseTotal;
        const expenseNoteValue = typeof previewData[`${fieldName}_note`] === 'string' 
          ? previewData[`${fieldName}_note`] 
          : "※ 사용한 경비는 영수증 필참";

        const formatCurrencyPreview = (value: string | number): string => {
          const num = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
          if (isNaN(num)) return '0';
          return num.toLocaleString('ko-KR');
        };

        const handleAddExpenseRow = () => {
          const currentRows = Array.isArray((field as any).rows) ? (field as any).rows : [];
          const newRow = { category: "", amount: 0, remarks: "" };
          handleFieldUpdate(field.id, { rows: [...currentRows, newRow] } as any);
        };

        const handleDeleteExpenseRow = (rowIndex: number) => {
          const currentRows = Array.isArray((field as any).rows) ? (field as any).rows : [];
          if (currentRows.length <= 1) return; // 최소 1개는 유지
          const newRows = currentRows.filter((_: any, idx: number) => idx !== rowIndex);
          handleFieldUpdate(field.id, { rows: newRows } as any);
        };

        return (
          <div className="w-full border border-gray-300 rounded p-2">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium">{field.label}</span>
              <button
                type="button"
                onClick={handleAddExpenseRow}
                className="px-2 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors flex items-center gap-1"
              >
                <Plus size={12} />
                항목 추가
              </button>
            </div>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr>
                  <th className="border border-gray-300 bg-gray-100 px-2 py-1 text-left">항목</th>
                  <th className="border border-gray-300 bg-gray-100 px-2 py-1 text-left">금액</th>
                  <th className="border border-gray-300 bg-gray-100 px-2 py-1 text-left">특이사항</th>
                  <th className="border border-gray-300 bg-gray-100 px-2 py-1 text-left w-16">삭제</th>
                </tr>
              </thead>
              <tbody>
                {expenseRows.map((row: any, rowIndex: number) => (
                  <tr key={rowIndex}>
                    <td className="border border-gray-300 px-2 py-1">
                      <input
                        type="text"
                        value={previewData[`${fieldName}_${rowIndex}_category`] || row.category || ""}
                        onChange={(e) => setPreviewData(prev => ({ ...prev, [`${fieldName}_${rowIndex}_category`]: e.target.value }))}
                        placeholder="항목"
                        className="w-full px-1 py-0.5 text-xs border border-gray-200 rounded"
                      />
                    </td>
                    <td className="border border-gray-300 px-2 py-1">
                      <input
                        type="text"
                        value={formatCurrencyPreview(previewData[`${fieldName}_${rowIndex}_amount`] || row.amount || 0)}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/,/g, '');
                          setPreviewData(prev => ({ ...prev, [`${fieldName}_${rowIndex}_amount`]: raw }));
                        }}
                        placeholder="금액"
                        className="w-full px-1 py-0.5 text-xs border border-gray-200 rounded"
                      />
                    </td>
                    <td className="border border-gray-300 px-2 py-1">
                      <input
                        type="text"
                        value={previewData[`${fieldName}_${rowIndex}_remarks`] || row.remarks || ""}
                        onChange={(e) => setPreviewData(prev => ({ ...prev, [`${fieldName}_${rowIndex}_remarks`]: e.target.value }))}
                        placeholder="특이사항"
                        className="w-full px-1 py-0.5 text-xs border border-gray-200 rounded"
                      />
                    </td>
                    <td className="border border-gray-300 px-2 py-1 text-center">
                      <button
                        type="button"
                        onClick={() => handleDeleteExpenseRow(rowIndex)}
                        disabled={expenseRows.length <= 1}
                        className="p-1 text-red-600 hover:text-red-800 hover:bg-red-50 rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        title="삭제"
                      >
                        <X size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-2 p-2 bg-gray-100 rounded">
              총 합계:{" "}
              <input
                type="text"
                value={formatCurrencyPreview(expenseTotalValue)}
                onChange={(e) => {
                  const raw = e.target.value.replace(/,/g, '');
                  setPreviewData(prev => ({ ...prev, [`${fieldName}_total`]: raw }));
                }}
                placeholder="합계"
                className="inline-block px-2 py-1 text-sm border border-gray-300 rounded bg-white"
                style={{ width: '150px' }}
              />
              원
            </div>
            <div className="mt-2 p-2 bg-orange-50 rounded">
              <input
                type="text"
                value={typeof expenseNoteValue === 'string' ? expenseNoteValue : "※ 사용한 경비는 영수증 필참"}
                onChange={(e) => setPreviewData(prev => ({ ...prev, [`${fieldName}_note`]: e.target.value }))}
                placeholder="안내 문구"
                className="w-full px-2 py-1 text-xs border border-gray-300 rounded bg-white"
              />
            </div>
          </div>
        );

      case "file":
        return (
          <div className="w-full">
            <input
              type="file"
              onChange={(e) => {
                const files = e.target.files;
                if (files && files.length > 0) {
                  setPreviewData(prev => ({ ...prev, [fieldName]: files[0].name }));
                }
              }}
              className="w-full px-2 py-1 text-sm border border-gray-300 rounded"
              disabled
            />
            {typeof previewValue === 'string' && previewValue && (
              <span className="text-xs text-gray-600 mt-1 block">{previewValue}</span>
            )}
          </div>
        );

      case "signature":
        return (
          <div className="w-full border-2 border-dashed border-gray-300 rounded p-4 text-center text-gray-500 text-sm">
            서명 필드
          </div>
        );

      case "image":
        return (
          <div className="w-full border-2 border-dashed border-gray-300 rounded p-4 text-center text-gray-500 text-sm">
            이미지 필드
          </div>
        );

      case "link":
        return (
          <input
            type="url"
            value={typeof previewValue === 'string' ? previewValue : ''}
            onChange={(e) => setPreviewData(prev => ({ ...prev, [fieldName]: e.target.value }))}
            placeholder={field.placeholder || "링크 입력"}
            className="w-full px-2 py-1 text-sm border border-gray-300 rounded"
          />
        );

      default:
        return (
          <input
            type="text"
            value={typeof previewValue === 'string' ? previewValue : ''}
            onChange={(e) => setPreviewData(prev => ({ ...prev, [fieldName]: e.target.value }))}
            placeholder={field.placeholder || "입력하세요"}
            className="w-full px-2 py-1 text-sm border border-gray-300 rounded"
          />
        );
    }
  };

  // 새 템플릿 생성
  const handleCreateTemplate = () => {
    resetForm();
    setShowCreateModal(true);
  };

  if (isLoading) {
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
    <div className="min-h-screen bg-gray-50">
      
      
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* 헤더 */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900">전자결재 양식 빌더</h1>
          <p className="mt-2 text-gray-600">
            드래그 앤 드롭으로 전자결재 양식을 쉽게 만들 수 있습니다.
          </p>
        </div>

        {/* 액션 버튼 */}
        <div className="mb-6">
          <button
            onClick={handleCreateTemplate}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Plus size={20} />
            새 양식 만들기
          </button>
        </div>

        {/* 템플릿 목록 */}
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
            <span className="ml-2 text-gray-600">로딩 중...</span>
          </div>
        ) : templates.length === 0 ? (
          <div className="text-center py-12">
            <FileText size={48} className="mx-auto text-gray-400 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">
              생성된 양식이 없습니다
            </h3>
            <p className="text-gray-500">
              첫 번째 전자결재 양식을 만들어보세요.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {templates.map((template) => (
              <div key={template.id} className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
                <div className="flex items-start justify-between mb-4">
                  <h3 className="text-lg font-semibold text-gray-900">
                    {template.name}
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleEditTemplate(template)}
                      className="p-1 text-gray-400 hover:text-blue-600 transition-colors"
                      title="편집"
                    >
                      <Edit size={16} />
                    </button>
                    <button
                      onClick={() => handleDeleteTemplate(template.id)}
                      className="p-1 text-gray-400 hover:text-red-600 transition-colors"
                      title="삭제"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
                
                <p className="text-sm text-gray-600 mb-4">
                  {template.description || "설명이 없습니다."}
                </p>
                
                <div className="text-xs text-gray-500">
                  생성일: {new Date(template.created_at).toLocaleDateString()}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 양식 빌더 모달 */}
        {showCreateModal && (
          <div className="fixed inset-0 bg-[#00000080] bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg w-full max-w-7xl h-[90vh] flex flex-col">
              {/* 모달 헤더 */}
              <div className="flex items-center justify-between p-6 border-b border-gray-200">
                <div className="flex items-center gap-4">
                  <h2 className="text-xl font-semibold text-gray-900">
                    {editingTemplate ? "양식 편집" : "새 양식 만들기"}
                  </h2>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="양식 이름"
                      value={templateName}
                      onChange={(e) => setTemplateName(e.target.value)}
                      className="px-3 py-1 border border-gray-300 rounded-lg text-sm"
                    />
                    <input
                      type="text"
                      placeholder="양식 설명"
                      value={templateDescription}
                      onChange={(e) => setTemplateDescription(e.target.value)}
                      className="px-3 py-1 border border-gray-300 rounded-lg text-sm"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowPreview(!showPreview)}
                    className="flex items-center gap-1 px-3 py-1 text-gray-600 hover:text-gray-800 transition-colors"
                  >
                    <Eye size={16} />
                    미리보기
                  </button>
                  <button
                    onClick={handleSaveTemplate}
                    className="flex items-center gap-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                  >
                    <Save size={16} />
                    저장
                  </button>
                  <button
                    onClick={() => setShowCreateModal(false)}
                    className="p-2 text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>

              {/* 모달 콘텐츠 */}
              <div className="flex-1 flex overflow-hidden">
                {/* 왼쪽 사이드바 - 필드 타입 */}
                <div className="w-64 bg-gray-50 border-r border-gray-200 p-4 overflow-y-auto">
                  <h3 className="text-sm font-semibold text-gray-700 mb-4">필드 타입</h3>
                  
                  {["기본", "선택", "고급"].map(category => (
                    <div key={category} className="mb-4">
                      <h4 className="text-xs font-medium text-gray-500 mb-2">{category}</h4>
                      <div className="space-y-1">
                        {fieldTypes
                          .filter(field => field.category === category)
                          .map(field => {
                            const Icon = field.icon;
                            return (
                              <div
                                key={field.type}
                                draggable
                                onDragStart={(e) => handleDragStart(e, field.type)}
                                className="flex items-center gap-2 p-2 bg-white border border-gray-200 rounded cursor-move hover:bg-gray-50 transition-colors"
                              >
                                <Icon size={16} className="text-gray-500" />
                                <span className="text-sm text-gray-700">{field.label}</span>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  ))}
                </div>

                {/* 중앙 캔버스 */}
                <div className="flex-1 p-4 overflow-auto">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-4">
                      <span className="text-sm text-gray-600">캔버스 크기:</span>
                      <input
                        type="number"
                        value={canvasSize.width}
                        onChange={(e) => setCanvasSize(prev => ({ ...prev, width: parseInt(e.target.value) || 800 }))}
                        className="w-20 px-2 py-1 border border-gray-300 rounded text-sm"
                      />
                      <span className="text-sm text-gray-600">×</span>
                      <input
                        type="number"
                        value={canvasSize.height}
                        onChange={(e) => setCanvasSize(prev => ({ ...prev, height: parseInt(e.target.value) || 1000 }))}
                        className="w-20 px-2 py-1 border border-gray-300 rounded text-sm"
                      />
                      <span className="text-sm text-gray-600">배경색:</span>
                      <input
                        type="color"
                        value={canvasBackground}
                        onChange={(e) => setCanvasBackground(e.target.value)}
                        className="w-8 h-8 border border-gray-300 rounded cursor-pointer"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-gray-600">확대/축소:</span>
                      <button
                        onClick={() => setZoom(prev => Math.max(0.5, prev - 0.1))}
                        className="px-2 py-1 text-sm border border-gray-300 rounded hover:bg-gray-50"
                      >
                        -
                      </button>
                      <span className="text-sm text-gray-600 w-12 text-center">
                        {Math.round(zoom * 100)}%
                      </span>
                      <button
                        onClick={() => setZoom(prev => Math.min(2, prev + 0.1))}
                        className="px-2 py-1 text-sm border border-gray-300 rounded hover:bg-gray-50"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div
                    ref={canvasRef}
                    onDrop={handleCanvasDrop}
                    onDragOver={(e) => e.preventDefault()}
                    className="relative border-2 border-dashed border-gray-300 rounded-lg mx-auto"
                    style={{
                      width: canvasSize.width * zoom,
                      height: canvasSize.height * zoom,
                      backgroundColor: canvasBackground,
                      transform: `scale(${zoom})`,
                      transformOrigin: 'top left',
                    }}
                  >
                    {formFields.map((field) => (
                      <div
                        key={field.id}
                        onClick={() => handleFieldSelect(field)}
                        onMouseDown={(e) => handleFieldMouseDown(e, field)}
                        className={`absolute border-2 rounded cursor-move transition-all ${
                          selectedField?.id === field.id
                            ? 'border-blue-500 bg-blue-50'
                            : 'border-gray-300 bg-white hover:border-gray-400'
                        }`}
                        style={{
                          left: field.position.x,
                          top: field.position.y,
                          width: field.position.width,
                          minHeight: field.position.height,
                        }}
                      >
                        <div className="p-2 h-full">
                          {/* 라벨 표시 (일부 타입은 라벨이 없음) */}
                          {field.type !== "header" && field.type !== "paragraph" && field.type !== "divider" && field.type !== "spacer" && (
                            <div className="text-xs font-medium text-gray-600 mb-1">
                              {field.label}
                              {field.required && <span className="text-red-500 ml-1">*</span>}
                            </div>
                          )}
                          {/* 실제 필드 컴포넌트 */}
                          <div className="pointer-events-auto">
                            {renderFieldComponent(field)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 오른쪽 사이드바 - 필드 속성 */}
                <div className="w-80 bg-gray-50 border-l border-gray-200 p-4 overflow-y-auto">
                  <h3 className="text-sm font-semibold text-gray-700 mb-4">결재선 설정</h3>

                  <div className="space-y-3 mb-6">
                    <div>
                      <label className="block text-xs text-gray-600 mb-1">단계 선택</label>
                      <select
                        value={stepCount}
                        onChange={(e) => {
                          const v = parseInt(e.target.value) || 1;
                          setStepCount(v);
                          ensureStepLength(v);
                        }}
                        className="w-full px-2 py-1 border border-gray-300 rounded text-sm"
                      >
                        <option value={1}>1단계</option>
                        <option value={2}>2단계</option>
                        <option value={3}>3단계</option>
                      </select>
                    </div>

                    {approvalSteps.slice(0, stepCount).map((s, idx) => {
                      const allUsers = [...gmUsers.map(u => ({ ...u, branch: '경영지원본부' })), ...ceoUsers.map(u => ({ ...u, branch: '대표이사' }))];
                      const selectedUserId = approvalStepCandidates[idx]?.[0] || "";
                      return (
                        <div key={idx}>
                          <label className="block text-xs text-gray-600 mb-1">{idx + 1}단계 승인자 선택</label>
                          <select
                            value={selectedUserId}
                            onChange={(e) => {
                              const selectedId = e.target.value;
                              setApprovalStepCandidates(prev => prev.map((c, i) => i === idx ? (selectedId ? [selectedId] : []) : c));
                              
                              // 선택된 사용자의 실제 직급을 확인하여 approverType 설정
                              if (!selectedId) return;
                              
                              const selectedGmUser = gmUsers.find(u => u.id === selectedId);
                              const selectedCeoUser = ceoUsers.find(u => u.id === selectedId);
                              const selectedUser = selectedGmUser || selectedCeoUser;
                              if (!selectedUser) return;
                              
                              const userBranch = selectedGmUser ? '경영지원본부' : '대표이사';
                              const userPosition = selectedUser.position_id ? userPositions.get(selectedUser.position_id) : null;
                              const userLevel = userPosition?.level || 0;
                              
                              // 직급에 따라 approverType 결정
                              // level 6 이상: CEO, level 5 이상: general_manager, 그 외: specific_user
                              let approverType = "specific_user";
                              if (userBranch === '대표이사' || userLevel >= 6) {
                                approverType = "ceo";
                              } else if (userLevel >= 5) {
                                approverType = "general_manager";
                              } else {
                                approverType = "specific_user";
                              }
                              
                              console.log(`[FormBuilder] 사용자 ${selectedUser.name} (level: ${userLevel}) → approverType: ${approverType}`);
                              
                              setApprovalSteps(prevSteps => prevSteps.map((p, i) => 
                                i === idx ? { ...p, approverType, approver_id: selectedId } : p
                              ));
                            }}
                            className="w-full px-2 py-1 border border-gray-300 rounded text-sm"
                          >
                            <option value="">승인자 선택</option>
                            {gmUsers.map(u => (
                              <option key={u.id} value={u.id}>경영지원본부 - {u.name}</option>
                            ))}
                            {ceoUsers.map(u => (
                              <option key={u.id} value={u.id}>대표이사 - {u.name}</option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>

                  <h3 className="text-sm font-semibold text-gray-700 mb-4">본문 프리셋</h3>
                  <div className="grid grid-cols-2 gap-2 mb-4">
                    <button onClick={insertOverviewPreset} className="px-2 py-1 border border-gray-300 rounded text-sm hover:bg-gray-100">개요</button>
                    <button onClick={insertPeriodPreset} className="px-2 py-1 border border-gray-300 rounded text-sm hover:bg-gray-100">기간</button>
                    <button onClick={insertContentPreset} className="px-2 py-1 border border-gray-300 rounded text-sm hover:bg-gray-100">내용</button>
                    <button onClick={insertAttachmentsPreset} className="px-2 py-1 border border-gray-300 rounded text-sm hover:bg-gray-100">첨부</button>
                    <button onClick={insertExpenseTablePreset} className="col-span-2 px-2 py-1 border border-gray-300 rounded text-sm hover:bg-gray-100">비용 표(합계)</button>
                  </div>

                  <h3 className="text-sm font-semibold text-gray-700 mb-4">필드 조합 프리셋</h3>
                  <div className="grid grid-cols-2 gap-2 mb-6">
                    <button onClick={insertTextWithCheckboxPreset} className="px-2 py-1 border border-gray-300 rounded text-sm hover:bg-gray-100">텍스트+체크박스</button>
                    <button onClick={insertTextWithSelectPreset} className="px-2 py-1 border border-gray-300 rounded text-sm hover:bg-gray-100">텍스트+드롭박스</button>
                    <button onClick={insertTextWithRadioPreset} className="px-2 py-1 border border-gray-300 rounded text-sm hover:bg-gray-100">텍스트+라디오</button>
                  </div>

                  <h3 className="text-sm font-semibold text-gray-700 mb-4">필드 속성</h3>
                  
                  {selectedField ? (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          필드 타입
                        </label>
                        <div className="text-xs text-gray-500 bg-gray-100 px-2 py-1 rounded">
                          {fieldTypes.find(f => f.type === selectedField.type)?.label || selectedField.type}
                        </div>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          필드 라벨
                        </label>
                        <input
                          type="text"
                          value={selectedField.label}
                          onChange={(e) => handleFieldUpdate(selectedField.id, { label: e.target.value })}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                        />
                      </div>
                      
                      {(selectedField.type === "text" || selectedField.type === "textarea" || selectedField.type === "text_with_checkbox" || selectedField.type === "text_with_select" || selectedField.type === "text_with_radio") && (
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            플레이스홀더
                          </label>
                          <input
                            type="text"
                            value={selectedField.placeholder || ""}
                            onChange={(e) => handleFieldUpdate(selectedField.id, { placeholder: e.target.value })}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                          />
                        </div>
                      )}

                      {selectedField.type === "text_with_checkbox" && (
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            체크박스 라벨
                          </label>
                          <input
                            type="text"
                            value={(selectedField as any).checkboxLabel || "체크"}
                            onChange={(e) => handleFieldUpdate(selectedField.id, { checkboxLabel: e.target.value } as any)}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                            placeholder="체크박스 옆에 표시될 텍스트"
                          />
                        </div>
                      )}

                      {selectedField.type === "text_with_select" && (
                        <>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              드롭다운 라벨
                            </label>
                            <input
                              type="text"
                              value={(selectedField as any).selectLabel || "선택"}
                              onChange={(e) => handleFieldUpdate(selectedField.id, { selectLabel: e.target.value } as any)}
                              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                              placeholder="드롭다운 옆에 표시될 텍스트"
                            />
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              드롭다운 옵션 (줄바꿈으로 구분)
                            </label>
                            <textarea
                              value={((selectedField as any).optionsText !== undefined 
                                ? (selectedField as any).optionsText 
                                : (selectedField.options || []).join('\n'))}
                              onChange={(e) => {
                                const textValue = e.target.value;
                                handleFieldUpdate(selectedField.id, { optionsText: textValue } as any);
                              }}
                              onBlur={(e) => {
                                const lines = e.target.value.split('\n');
                                const options = lines
                                  .map(line => line.trim())
                                  .filter(o => o.length > 0);
                                handleFieldUpdate(selectedField.id, { 
                                  options,
                                  optionsText: options.join('\n')
                                } as any);
                              }}
                              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono"
                              rows={6}
                              style={{ whiteSpace: 'pre', resize: 'vertical', wordBreak: 'normal' }}
                              placeholder={`옵션 1
옵션 2
옵션 3`}
                            />
                            <p className="text-xs text-gray-500 mt-1">
                              각 옵션을 한 줄씩 입력하세요. Enter로 줄바꿈합니다.
                            </p>
                          </div>
                        </>
                      )}

                      {selectedField.type === "text_with_radio" && (
                        <>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              라디오 버튼 라벨
                            </label>
                            <input
                              type="text"
                              value={(selectedField as any).radioLabel || "선택"}
                              onChange={(e) => handleFieldUpdate(selectedField.id, { radioLabel: e.target.value } as any)}
                              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                              placeholder="라디오 버튼 앞에 표시될 텍스트"
                            />
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              라디오 버튼 옵션 (줄바꿈으로 구분)
                            </label>
                            <textarea
                              value={((selectedField as any).optionsText !== undefined 
                                ? (selectedField as any).optionsText 
                                : (selectedField.options || []).join('\n'))}
                              onChange={(e) => {
                                const textValue = e.target.value;
                                handleFieldUpdate(selectedField.id, { optionsText: textValue } as any);
                              }}
                              onBlur={(e) => {
                                const lines = e.target.value.split('\n');
                                const options = lines
                                  .map(line => line.trim())
                                  .filter(o => o.length > 0);
                                handleFieldUpdate(selectedField.id, { 
                                  options,
                                  optionsText: options.join('\n')
                                } as any);
                              }}
                              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono"
                              rows={6}
                              style={{ whiteSpace: 'pre', resize: 'vertical', wordBreak: 'normal' }}
                              placeholder={`옵션 1
옵션 2
옵션 3`}
                            />
                            <p className="text-xs text-gray-500 mt-1">
                              각 옵션을 한 줄씩 입력하세요. Enter로 줄바꿈합니다.
                            </p>
                          </div>
                        </>
                      )}

                      {(selectedField.type === "select" || selectedField.type === "radio" || selectedField.type === "checkbox") && (
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            옵션 (줄바꿈으로 구분)
                          </label>
                          <textarea
                            value={((selectedField as any).optionsText !== undefined 
                              ? (selectedField as any).optionsText 
                              : (selectedField.options || []).join('\n'))}
                            onChange={(e) => {
                              // 원본 텍스트를 그대로 저장하여 엔터 입력이 가능하도록 함
                              const textValue = e.target.value;
                              handleFieldUpdate(selectedField.id, { optionsText: textValue } as any);
                            }}
                            onBlur={(e) => {
                              // 포커스를 잃을 때만 필터링하여 최종 옵션 배열 생성
                              const lines = e.target.value.split('\n');
                              const options = lines
                                .map(line => line.trim())
                                .filter(o => o.length > 0);
                              // 필터링된 결과를 optionsText에도 반영 (빈 줄 제거)
                              handleFieldUpdate(selectedField.id, { 
                                options,
                                optionsText: options.join('\n')
                              } as any);
                            }}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono"
                            rows={6}
                            style={{ whiteSpace: 'pre', resize: 'vertical', wordBreak: 'normal' }}
                            placeholder={`옵션 1
옵션 2
옵션 3`}
                          />
                          <p className="text-xs text-gray-500 mt-1">
                            각 옵션을 한 줄씩 입력하세요. Enter로 줄바꿈합니다.
                          </p>
                        </div>
                      )}

                      {selectedField.type === "checkbox" && (
                        <div className="grid grid-cols-1 gap-2">
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">체크 시 텍스트를 넣을 대상 필드 ID</label>
                            <input
                              type="text"
                              value={(selectedField as any).meta?.injectOnCheck?.targetFieldId || ""}
                              onChange={(e) => {
                                const meta = { ...(selectedField as any).meta, injectOnCheck: { ...((selectedField as any).meta?.injectOnCheck || {}), targetFieldId: e.target.value } };
                                handleFieldUpdate(selectedField.id, { meta } as any);
                              }}
                              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                              placeholder="예: reason"
                            />
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">체크 시 넣을 텍스트</label>
                            <input
                              type="text"
                              value={(selectedField as any).meta?.injectOnCheck?.text || ""}
                              onChange={(e) => {
                                const meta = { ...(selectedField as any).meta, injectOnCheck: { ...((selectedField as any).meta?.injectOnCheck || {}), text: e.target.value } };
                                handleFieldUpdate(selectedField.id, { meta } as any);
                              }}
                              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                              placeholder="예: 긴급 사유: ..."
                            />
                          </div>
                        </div>
                      )}

                      {selectedField.type === "number" && (
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              최소값
                            </label>
                            <input
                              type="number"
                              value={selectedField.validation?.min || ""}
                              onChange={(e) => handleFieldUpdate(selectedField.id, { 
                                validation: { ...selectedField.validation, min: parseInt(e.target.value) || undefined }
                              })}
                              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              최대값
                            </label>
                            <input
                              type="number"
                              value={selectedField.validation?.max || ""}
                              onChange={(e) => handleFieldUpdate(selectedField.id, { 
                                validation: { ...selectedField.validation, max: parseInt(e.target.value) || undefined }
                              })}
                              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                            />
                          </div>
                        </div>
                      )}

                      {selectedField.type === "table" && (
                        <div className="space-y-3">
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              행 수
                            </label>
                            <input
                              type="number"
                              min="1"
                              max="20"
                              value={(selectedField as any).rows || 3}
                              onChange={(e) => {
                                const rows = parseInt(e.target.value) || 3;
                                handleFieldUpdate(selectedField.id, { rows } as any);
                              }}
                              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between mb-2">
                              <label className="block text-sm font-medium text-gray-700">
                                컬럼 설정
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  const currentColumns = (selectedField as any).columns || [{ id: 'col1', label: '컬럼 1' }];
                                  const newColumnId = `col${Date.now()}`;
                                  const newColumns = [...currentColumns, { id: newColumnId, label: `컬럼 ${currentColumns.length + 1}` }];
                                  handleFieldUpdate(selectedField.id, { columns: newColumns } as any);
                                }}
                                className="text-xs px-2 py-1 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
                              >
                                + 컬럼 추가
                              </button>
                            </div>
                            <div className="space-y-2 max-h-48 overflow-y-auto">
                              {((selectedField as any).columns || [{ id: 'col1', label: '컬럼 1' }]).map((col: any, index: number) => (
                                <div key={col.id || index} className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    value={col.label || ''}
                                    onChange={(e) => {
                                      const currentColumns = (selectedField as any).columns || [];
                                      const updatedColumns = currentColumns.map((c: any, idx: number) =>
                                        (c.id === col.id || idx === index) ? { ...c, label: e.target.value } : c
                                      );
                                      handleFieldUpdate(selectedField.id, { columns: updatedColumns } as any);
                                    }}
                                    className="flex-1 px-2 py-1 border border-gray-300 rounded text-sm"
                                    placeholder={`컬럼 ${index + 1}`}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const currentColumns = (selectedField as any).columns || [];
                                      const updatedColumns = currentColumns.filter((c: any, idx: number) => 
                                        !(c.id === col.id || idx === index)
                                      );
                                      // 최소 1개 컬럼은 유지
                                      if (updatedColumns.length === 0) {
                                        updatedColumns.push({ id: 'col1', label: '컬럼 1' });
                                      }
                                      handleFieldUpdate(selectedField.id, { columns: updatedColumns } as any);
                                    }}
                                    className="p-1 text-red-600 hover:text-red-800 hover:bg-red-50 rounded transition-colors"
                                    title="삭제"
                                  >
                                    <X size={16} />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                      
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={selectedField.required || false}
                          onChange={(e) => handleFieldUpdate(selectedField.id, { required: e.target.checked })}
                          className="rounded border-gray-300"
                        />
                        <label className="text-sm text-gray-700">필수 입력</label>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          크기 조절
                        </label>
                        <div className="space-y-2">
                          <div>
                            <label className="block text-xs text-gray-600 mb-1">너비 (px)</label>
                            <input
                              type="number"
                              value={selectedField.position.width}
                              onChange={(e) => handleFieldUpdate(selectedField.id, {
                                position: { ...selectedField.position, width: parseInt(e.target.value) || 200 }
                              })}
                              className="w-full px-2 py-1 border border-gray-300 rounded text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-gray-600 mb-1">높이 (px)</label>
                            <input
                              type="number"
                              value={selectedField.position.height}
                              onChange={(e) => handleFieldUpdate(selectedField.id, {
                                position: { ...selectedField.position, height: parseInt(e.target.value) || 40 }
                              })}
                              className="w-full px-2 py-1 border border-gray-300 rounded text-sm"
                            />
                          </div>
                        </div>
                      </div>
                      
                      <div className="pt-4 border-t border-gray-200 flex items-center gap-2">
                        <button
                          onClick={() => handleFieldCopy(selectedField)}
                          className="flex items-center gap-1 px-3 py-1 text-sm text-gray-600 hover:text-gray-800 transition-colors"
                        >
                          <Copy size={14} />
                          복사
                        </button>
                        <button
                          onClick={() => handleFieldDelete(selectedField.id)}
                          className="flex items-center gap-1 px-3 py-1 text-sm text-red-600 hover:text-red-800 transition-colors"
                        >
                          <Trash2 size={14} />
                          삭제
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-gray-500">
                      필드를 선택하면 속성을 편집할 수 있습니다.
                    </p>
                  )}
                </div>
              </div>
            </div>
            {/* 미리보기 오버레이 */}
            {showPreview && (
              <div className="absolute inset-0 bg-[#00000080] bg-opacity-60 flex items-center justify-center z-50">
                <div className="bg-white rounded-lg w-[1000px] max-h-[90vh] overflow-auto p-6 relative">
                  <button
                    onClick={() => setShowPreview(false)}
                    className="absolute top-3 right-3 text-gray-500 hover:text-gray-700"
                    title="닫기"
                  >
                    <X size={18} />
                  </button>
                  {
                    (() => {
                      const stepsToSave = approvalSteps.slice(0, stepCount).map((s, idx) => ({
                        step: idx + 1,
                        approverType: s.approverType,
                        required: s.required,
                      }));
                      const baseCandidates = approvalStepCandidates.slice(0, stepCount).map((arr) => Array.isArray(arr) ? arr : []);
                      const filledCandidates = baseCandidates.map((arr, idx) => {
                        if (arr.length > 0) return arr;
                        const step = stepsToSave[idx];
                        if (step.approverType === 'general_manager') return gmUsers.map(u => u.id);
                        if (step.approverType === 'ceo') return ceoUsers.map(u => u.id);
                        return [] as string[];
                      });
                      const previewTemplate: any = {
                        id: "preview-temp",
                        name: templateName || "미리보기",
                        category: "미리보기",
                        description: templateDescription || "",
                        fields: formFields,
                        approval_flow: {
                          steps: stepsToSave,
                          min_steps: stepCount,
                          max_steps: stepCount,
                          candidates: filledCandidates,
                        },
                        required_attachments: [],
                        is_active: true,
                        sort_order: 0,
                        created_at: new Date().toISOString(),
                        updated_at: new Date().toISOString(),
                      };
                      return (
                        <ApprovalFormRenderer
                          template={previewTemplate}
                          initialData={{}}
                          onSubmit={() => {}}
                          readonly={true}
                          loading={false}
                          documentInfo={{ applicant_name: user?.name || "기안자" }}
                        />
                      );
                    })()
                  }
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
