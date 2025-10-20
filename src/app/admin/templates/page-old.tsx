"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthContext";
import {
  getContractTemplates,
  saveContractTemplate,
  deleteContractTemplate,
} from "@/lib/contractTemplate";
import { logger } from "@/lib/logger";
import { Plus, Edit, Trash2, Upload, FileText, Eye } from "lucide-react";

interface TemplateField {
  id: string;
  template_id: string;
  field_name: string;
  field_label: string;
  field_type: string;
  position_x: number;
  position_y: number;
  width: number;
  height: number;
  font_size: number;
  page_number: number;
  is_required: boolean;
  default_value?: string;
}

interface ContractTemplate {
  id: string;
  name: string;
  description?: string;
  file_data: string;
  file_type: string;
  file_name: string;
  created_at: string;
  template_fields?: TemplateField[];
}

export default function AdminTemplatesPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [templates, setTemplates] = useState<ContractTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState("");
  const [newTemplateDescription, setNewTemplateDescription] = useState("");
  const [newTemplateFile, setNewTemplateFile] = useState<File | null>(null);
  const [editingTemplate, setEditingTemplate] = useState<ContractTemplate | null>(null);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  
  // 필드 관리 상태
  const [showFieldManager, setShowFieldManager] = useState(false);
  const [selectedTemplateForFields, setSelectedTemplateForFields] = useState<ContractTemplate | null>(null);
  const [templateFields, setTemplateFields] = useState<TemplateField[]>([]);
  const [newField, setNewField] = useState({
    field_name: "",
    field_label: "",
    field_type: "text",
    position_x: 0,
    position_y: 0,
    width: 100,
    height: 30,
    font_size: 12,
    page_number: 1,
    is_required: false,
    default_value: "",
    field_id: "" // 필드 ID 추가
  });

  // DOCX 미리보기 및 필드 그리기 상태
  const [showTemplatePreview, setShowTemplatePreview] = useState(false);
  const [templatePreviewUrl, setTemplatePreviewUrl] = useState<string | null>(null);
  const [isDrawingField, setIsDrawingField] = useState(false);
  const [fieldDrawStart, setFieldDrawStart] = useState<{ x: number; y: number } | null>(null);
  const [fieldDrawCurrent, setFieldDrawCurrent] = useState<{ x: number; y: number } | null>(null);
  const [showFieldLabelInput, setShowFieldLabelInput] = useState(false);
  const [pendingFieldPosition, setPendingFieldPosition] = useState<any>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [allPages, setAllPages] = useState<string[]>([]);

  useEffect(() => {
    if (!isLoading && (!user || !user.is_super_admin)) {
      router.push("/");
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    if (user?.is_super_admin) {
      loadTemplates();
    }
  }, [user]);

  const loadTemplates = async () => {
    setLoading(true);
    setError(null);
    try {
      const fetchedTemplates = await getContractTemplates();
      setTemplates(fetchedTemplates);
    } catch (err) {
      logger.error("Failed to load templates:", err);
      setError("템플릿을 불러오는데 실패했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files[0]) {
      const file = event.target.files[0];
      
      // 파일 크기 제한 (10MB)
      if (file.size > 10 * 1024 * 1024) {
        setMessage({ type: "error", text: "파일 크기는 10MB를 초과할 수 없습니다." });
        return;
      }

      // DOCX, PDF 파일만 허용
      const allowedExtensions = ['.docx', '.pdf'];
      const fileExtension = file.name.toLowerCase().substring(file.name.lastIndexOf('.'));
      if (!allowedExtensions.includes(fileExtension)) {
        setMessage({ type: "error", text: "DOCX 또는 PDF 파일만 업로드 가능합니다." });
        return;
      }
      
      setNewTemplateFile(file);
    }
  };

  const handleSaveTemplate = async () => {
    if (!newTemplateName || !newTemplateFile) {
      alert("템플릿 이름과 파일을 모두 입력해주세요.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const reader = new FileReader();
      reader.readAsDataURL(newTemplateFile);
      reader.onloadend = async () => {
        const base64data = reader.result?.toString().split(",")[1];
        if (base64data) {
          await saveContractTemplate(
            newTemplateName,
            base64data,
            newTemplateFile.type,
            newTemplateFile.name,
            newTemplateDescription
          );
          setMessage({ type: "success", text: "템플릿이 성공적으로 업로드되었습니다." });
          setShowUploadModal(false);
          setNewTemplateName("");
          setNewTemplateDescription("");
          setNewTemplateFile(null);
          loadTemplates();
        } else {
          throw new Error("파일을 base64로 인코딩하는데 실패했습니다.");
        }
      };
    } catch (err) {
      logger.error("Failed to save template:", err);
      setError("템플릿 저장에 실패했습니다.");
      setMessage({ type: "error", text: `템플릿 저장에 실패했습니다: ${err instanceof Error ? err.message : '알 수 없는 오류'}` });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    if (!confirm("정말로 이 템플릿을 삭제하시겠습니까?")) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await deleteContractTemplate(id);
      setMessage({ type: "success", text: "템플릿이 성공적으로 삭제되었습니다." });
      loadTemplates();
    } catch (err) {
      logger.error("Failed to delete template:", err);
      setError("템플릿 삭제에 실패했습니다.");
      setMessage({ type: "error", text: `템플릿 삭제에 실패했습니다: ${err instanceof Error ? err.message : '알 수 없는 오류'}` });
    } finally {
      setLoading(false);
    }
  };

  const handleEditTemplate = (template: ContractTemplate) => {
    setEditingTemplate(template);
    setNewTemplateName(template.name);
    setNewTemplateDescription(template.description || "");
    setShowUploadModal(true); // Re-use upload modal for editing
  };

  const handleUpdateTemplate = async () => {
    if (!editingTemplate || !newTemplateName) {
      alert("템플릿 이름이 필요합니다.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      let fileData = editingTemplate.file_data;
      let fileType = editingTemplate.file_type;
      let fileName = editingTemplate.file_name;

      if (newTemplateFile) {
        const reader = new FileReader();
        reader.readAsDataURL(newTemplateFile);
        await new Promise<void>((resolve, reject) => {
          reader.onloadend = () => {
            const base64data = reader.result?.toString().split(",")[1];
            if (base64data) {
              fileData = base64data;
              fileType = newTemplateFile.type;
              fileName = newTemplateFile.name;
              resolve();
            } else {
              reject(new Error("파일을 base64로 인코딩하는데 실패했습니다."));
            }
          };
          reader.onerror = reject;
        });
      }

      await saveContractTemplate(
        newTemplateName,
        fileData,
        fileType,
        fileName,
        newTemplateDescription
      );
      setMessage({ type: "success", text: "템플릿이 성공적으로 업데이트되었습니다." });
      setShowUploadModal(false);
      setEditingTemplate(null);
      setNewTemplateName("");
      setNewTemplateDescription("");
      setNewTemplateFile(null);
      loadTemplates();
    } catch (err) {
      logger.error("Failed to update template:", err);
      setError("템플릿 업데이트에 실패했습니다.");
      setMessage({ type: "error", text: `템플릿 업데이트에 실패했습니다: ${err instanceof Error ? err.message : '알 수 없는 오류'}` });
    } finally {
      setLoading(false);
    }
  };

  const handleCloseModal = () => {
    setShowUploadModal(false);
    setEditingTemplate(null);
    setNewTemplateName("");
    setNewTemplateDescription("");
    setNewTemplateFile(null);
  };

  // 필드 관리 함수들
  const loadTemplateFields = async (templateId: string) => {
    try {
      const response = await fetch(`/api/contract-templates/${templateId}/fields`);
      if (response.ok) {
        const data = await response.json();
        setTemplateFields(data.fields || []);
      }
    } catch (err) {
      logger.error("Failed to load template fields:", err);
    }
  };

  const handleManageFields = (template: ContractTemplate) => {
    setSelectedTemplateForFields(template);
    setShowFieldManager(true);
    loadTemplateFields(template.id);
  };

  // 템플릿 미리보기 함수들
  const handlePreviewTemplate = async (template: ContractTemplate) => {
    try {
      setSelectedTemplateForFields(template);
      setShowTemplatePreview(true);
      loadTemplateFields(template.id);
      
      // 파일을 이미지로 변환하여 미리보기
      const response = await fetch(`/api/contract-templates/${template.id}`);
      if (response.ok) {
        const data = await response.json();
        const templateData = data.template;
        
        // base64 데이터를 ArrayBuffer로 변환
        const binaryString = atob(templateData.file_data);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }
        
        // PDF 파일인지 확인
        if (templateData.file_type === 'application/pdf') {
          // PDF 처리
          const pdfjsLib = await import('pdfjs-dist');
          pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
          
          const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
          const pageImages: string[] = [];
          
          // 각 페이지를 이미지로 변환
          for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
            const page = await pdf.getPage(pageNum);
            const viewport = page.getViewport({ scale: 2.0 });
            
            const canvas = document.createElement('canvas');
            const context = canvas.getContext('2d');
            if (!context) {
              throw new Error('Canvas context not available');
            }
            canvas.height = viewport.height;
            canvas.width = viewport.width;
            
            await page.render({
              canvasContext: context,
              viewport: viewport,
              canvas: canvas
            }).promise;
            
            const imageDataUrl = canvas.toDataURL('image/png', 1.0);
            pageImages.push(imageDataUrl);
          }
          
          setTemplatePreviewUrl(pageImages[0]);
          setAllPages(pageImages);
          setTotalPages(pdf.numPages);
          setCurrentPage(1);
          return;
        }
        
        // DOCX 파일 처리
        const mammoth = await import("mammoth");
        const html2canvas = await import("html2canvas");
        
        // DOCX를 HTML로 변환
        const result = await mammoth.convertToHtml({ arrayBuffer: bytes.buffer });
        const htmlContent = result.value;

        // HTML에서 페이지 브레이크 찾기 (mammoth가 자동으로 추가하는 경우)
        const pageBreakRegex = /<div[^>]*class="page-break"[^>]*><\/div>/gi;
        const hasPageBreaks = pageBreakRegex.test(htmlContent);
        
        if (hasPageBreaks) {
          // 페이지 브레이크로 분할
          const pages = htmlContent.split(pageBreakRegex);
          const pageImages: string[] = [];
          
          for (let i = 0; i < pages.length; i++) {
            if (pages[i].trim()) {
              const tempDiv = document.createElement('div');
              tempDiv.innerHTML = pages[i];
              tempDiv.style.cssText = `
                width: 800px;
                padding: 40px;
                background: white;
                font-family: 'Malgun Gothic', sans-serif;
                font-size: 14px;
                line-height: 1.6;
                color: #333;
                box-shadow: 0 0 10px rgba(0,0,0,0.1);
                margin: 20px;
                white-space: pre-wrap;
                position: absolute;
                left: -9999px;
                top: -9999px;
              `;
              
              document.body.appendChild(tempDiv);
              
              const canvas = await html2canvas.default(tempDiv, {
                width: 800,
                height: tempDiv.scrollHeight,
                scale: 2,
                useCORS: true,
                allowTaint: true
              });
              
              const imageDataUrl = canvas.toDataURL('image/png', 1.0);
              pageImages.push(imageDataUrl);
              
              document.body.removeChild(tempDiv);
            }
          }
          
          setTemplatePreviewUrl(pageImages[0]);
          setAllPages(pageImages);
          setTotalPages(pageImages.length);
          setCurrentPage(1);
          return;
        }

        // 페이지 브레이크가 없는 경우 고정 높이로 분할
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = htmlContent;
        tempDiv.style.cssText = `
          width: 800px;
          padding: 40px;
          background: white;
          font-family: 'Malgun Gothic', sans-serif;
          font-size: 14px;
          line-height: 1.6;
          color: #333;
          box-shadow: 0 0 10px rgba(0,0,0,0.1);
          margin: 20px;
          white-space: pre-wrap;
          position: absolute;
          left: -9999px;
          top: -9999px;
        `;
        
        document.body.appendChild(tempDiv);

        // 페이지별로 분할하여 처리
        const pageHeight = 1200; // A4 크기 기준 (약 1200px, 여백 포함)
        const totalHeight = tempDiv.scrollHeight;
        const pageCount = Math.ceil(totalHeight / pageHeight);
        
        const pageImages: string[] = [];
        
        // 페이지가 1개인 경우 그대로 처리
        if (pageCount === 1) {
          const canvas = await html2canvas.default(tempDiv, {
            width: 800,
            height: totalHeight,
            scale: 2,
            useCORS: true,
            allowTaint: true
          });
          const imageDataUrl = canvas.toDataURL('image/png', 1.0);
          pageImages.push(imageDataUrl);
        } else {
          // 여러 페이지인 경우 분할 처리
          for (let i = 0; i < pageCount; i++) {
            // 각 페이지별로 div 복사
            const pageDiv = tempDiv.cloneNode(true) as HTMLElement;
            pageDiv.style.position = 'absolute';
            pageDiv.style.left = '-9999px';
            pageDiv.style.top = '-9999px';
            pageDiv.style.height = `${pageHeight}px`;
            pageDiv.style.overflow = 'hidden';
            pageDiv.style.transform = `translateY(-${i * pageHeight}px)`;
            pageDiv.style.width = '800px';
            pageDiv.style.padding = '40px';
            pageDiv.style.background = 'white';
            
            document.body.appendChild(pageDiv);
            
            // 각 페이지를 캔버스로 변환
            const canvas = await html2canvas.default(pageDiv, {
              width: 800,
              height: pageHeight,
              scale: 2,
              useCORS: true,
              allowTaint: true
            });
            
            // 캔버스를 이미지 데이터 URL로 변환
            const imageDataUrl = canvas.toDataURL('image/png', 1.0);
            pageImages.push(imageDataUrl);
            
            // 임시 div 제거
            document.body.removeChild(pageDiv);
          }
        }

        // 임시 div 제거
        document.body.removeChild(tempDiv);
        
        setTemplatePreviewUrl(pageImages[0]);
        setAllPages(pageImages);
        setTotalPages(pageCount);
        setCurrentPage(1);
      }
    } catch (error) {
      logger.error("Failed to preview template:", error);
      setMessage({ type: "error", text: "템플릿 미리보기에 실패했습니다." });
    }
  };

  // 필드 그리기 시작
  const handleMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!isDrawingField) return;
    
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    
    // 올바른 좌표 변환: 여백 오프셋 고려
    const PAGE_MARGIN_OFFSET = 40;
    const adjustedX = x - PAGE_MARGIN_OFFSET;
    const adjustedY = y - PAGE_MARGIN_OFFSET;
    
    // 스케일 팩터 고려 (2배 스케일이므로 0.5로 나누기)
    const scaledX = adjustedX / 2;
    const scaledY = adjustedY / 2;
    
    // 음수 좌표 방지
    const finalX = Math.max(0, scaledX);
    const finalY = Math.max(0, scaledY);
    
    setFieldDrawStart({ x: finalX, y: finalY });
    setFieldDrawCurrent({ x: finalX, y: finalY });
  };

  // 필드 그리기 중
  const handleMouseMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!isDrawingField || !fieldDrawStart) return;
    
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    
    // 올바른 좌표 변환: 여백 오프셋 고려
    const PAGE_MARGIN_OFFSET = 40;
    const adjustedX = x - PAGE_MARGIN_OFFSET;
    const adjustedY = y - PAGE_MARGIN_OFFSET;
    
    // 스케일 팩터 고려 (2배 스케일이므로 0.5로 나누기)
    const scaledX = adjustedX / 2;
    const scaledY = adjustedY / 2;
    
    // 음수 좌표 방지
    const finalX = Math.max(0, scaledX);
    const finalY = Math.max(0, scaledY);
    
    setFieldDrawCurrent({ x: finalX, y: finalY });
  };

  // 필드 그리기 완료
  const handleMouseUp = () => {
    if (!isDrawingField || !fieldDrawStart || !fieldDrawCurrent) return;
    
    const width = Math.abs(fieldDrawCurrent.x - fieldDrawStart.x);
    const height = Math.abs(fieldDrawCurrent.y - fieldDrawStart.y);
    
    if (width > 10 && height > 10) {
      const x = Math.min(fieldDrawStart.x, fieldDrawCurrent.x);
      const y = Math.min(fieldDrawStart.y, fieldDrawCurrent.y);
      
      setPendingFieldPosition({
        position_x: x,
        position_y: y,
        width: width,
        height: height,
        page_number: currentPage
      });
      setShowFieldLabelInput(true);
    }
    
    setIsDrawingField(false);
    setFieldDrawStart(null);
    setFieldDrawCurrent(null);
  };

  // 필드 라벨 입력 완료
  const handleFieldLabelSubmit = async () => {
    if (!pendingFieldPosition || !newField.field_label.trim()) {
      alert("필드 이름을 입력해주세요.");
      return;
    }
    
    // 필드 이름을 자동으로 생성 (한글을 영문으로 변환)
    const generateFieldName = (label: string) => {
      const fieldNameMap: { [key: string]: string } = {
        '작성자명': 'author_name',
        '작성자': 'author',
        '계약일자': 'contract_date',
        '계약일': 'contract_date',
        '시작일': 'start_date',
        '종료일': 'end_date',
        '근무지': 'workplace',
        '업무장소': 'workplace',
        '급여': 'salary',
        '월급': 'monthly_salary',
        '연락처': 'contact',
        '전화번호': 'phone',
        '주소': 'address',
        '이메일': 'email',
        '서명': 'signature',
        '날짜': 'date',
        '이름': 'name',
        '성명': 'full_name'
      };
      
      return fieldNameMap[label] || label.replace(/[^가-힣a-zA-Z0-9]/g, '').toLowerCase();
    };
    
    const fieldData = {
      field_name: generateFieldName(newField.field_label),
      field_label: newField.field_label,
      field_type: "text",
      position_x: pendingFieldPosition.position_x,
      position_y: pendingFieldPosition.position_y,
      width: pendingFieldPosition.width,
      height: pendingFieldPosition.height,
      font_size: 12,
      page_number: pendingFieldPosition.page_number,
      is_required: false,
      default_value: "",
      field_id: newField.field_id || generateFieldName(newField.field_label) // 필드 ID 추가
    };
    
    try {
      const response = await fetch(`/api/contract-templates/${selectedTemplateForFields?.id}/fields`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fieldData),
      });

      if (response.ok) {
        setMessage({ type: "success", text: "필드가 성공적으로 추가되었습니다." });
        loadTemplateFields(selectedTemplateForFields?.id || '');
        setShowFieldLabelInput(false);
        setPendingFieldPosition(null);
        setNewField({
          field_name: "",
          field_label: "",
          field_type: "text",
          position_x: 0,
          position_y: 0,
          width: 100,
          height: 30,
          font_size: 12,
          page_number: 1,
          is_required: false,
          default_value: "",
          field_id: ""
        });
      } else {
        const error = await response.json();
        setMessage({ type: "error", text: error.error || "필드 추가에 실패했습니다." });
      }
    } catch (error) {
      logger.error("Failed to save field:", error);
      setMessage({ type: "error", text: "필드 추가 중 오류가 발생했습니다." });
    }
  };

  // 페이지 네비게이션
  const handlePageChange = (newPage: number) => {
    if (newPage >= 1 && newPage <= totalPages) {
      setCurrentPage(newPage);
    }
  };


  const handleDeleteField = async (fieldId: string) => {
    if (!confirm("정말로 이 필드를 삭제하시겠습니까?")) {
      return;
    }

    try {
      const response = await fetch(`/api/contract-templates/${selectedTemplateForFields?.id}/fields/${fieldId}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        setMessage({ type: "success", text: "필드가 성공적으로 삭제되었습니다." });
        loadTemplateFields(selectedTemplateForFields!.id);
      } else {
        throw new Error('필드 삭제에 실패했습니다.');
      }
    } catch (err) {
      logger.error("Failed to delete field:", err);
      setMessage({ type: "error", text: `필드 삭제에 실패했습니다: ${err instanceof Error ? err.message : '알 수 없는 오류'}` });
    }
  };


  if (isLoading || !user || !user.is_super_admin) {
    return (
      <div className="flex justify-center items-center min-h-screen">
        <p>권한이 없습니다.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100">
      <main className="max-w-7xl mx-auto py-6 sm:px-6 lg:px-8">
        <div className="px-4 py-6 sm:px-0">
          <h1 className="text-3xl font-bold text-gray-900 mb-6">계약서 템플릿 관리</h1>

          {message && (
            <div
              className={`mb-4 p-3 rounded-md text-sm ${
                message.type === "success"
                  ? "bg-green-100 text-green-800"
                  : "bg-red-100 text-red-800"
              }`}
            >
              {message.text}
            </div>
          )}

          <div className="bg-white shadow overflow-hidden sm:rounded-lg mb-6">
            <div className="px-4 py-5 sm:px-6 flex justify-between items-center">
              <h2 className="text-lg leading-6 font-medium text-gray-900">
                등록된 템플릿
              </h2>
              <button
                onClick={() => setShowUploadModal(true)}
                className="inline-flex items-center px-4 py-2 border border-transparent shadow-sm text-sm font-medium rounded-md text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
              >
                <Plus className="-ml-1 mr-2 h-5 w-5" aria-hidden="true" />
                템플릿 업로드
              </button>
            </div>
            {loading ? (
              <div className="px-6 py-12 text-center">
                <p className="text-gray-500">템플릿을 불러오는 중...</p>
              </div>
            ) : error ? (
              <div className="px-6 py-12 text-center text-red-600">
                <p>{error}</p>
              </div>
            ) : (
              <div className="divide-y divide-gray-200">
                {templates.length === 0 ? (
                  <div className="px-6 py-12 text-center">
                    <FileText size={48} className="mx-auto text-gray-400 mb-4" />
                    <p className="text-gray-500">등록된 템플릿이 없습니다.</p>
                    <p className="text-gray-400 text-sm mt-2">
                      &quot;템플릿 업로드&quot; 버튼을 클릭하여 새 템플릿을 추가하세요.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-gray-200">
                    {templates.map((template) => (
                      <div key={template.id} className="px-6 py-4 hover:bg-gray-50">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm font-medium text-indigo-600">
                              {template.name}
                            </p>
                            <p className="mt-1 text-sm text-gray-500">
                              {template.description || "설명 없음"}
                            </p>
                            <p className="mt-1 text-xs text-gray-400">
                              업로드일: {new Date(template.created_at).toLocaleDateString()}
                            </p>
                          </div>
                          <div className="flex items-center space-x-4">
                            <button
                              onClick={() => handlePreviewTemplate(template)}
                              className="text-green-600 hover:text-green-900"
                              title="필드 지정"
                            >
                              <Eye size={20} />
                            </button>
                            <button
                              onClick={() => handleManageFields(template)}
                              className="text-blue-600 hover:text-blue-900"
                              title="필드 관리"
                            >
                              <Edit size={20} />
                            </button>
                            <button
                              onClick={() => handleEditTemplate(template)}
                              className="text-indigo-600 hover:text-indigo-900"
                              title="수정"
                            >
                              <Edit size={20} />
                            </button>
                            <button
                              onClick={() => handleDeleteTemplate(template.id)}
                              className="text-red-600 hover:text-red-900"
                              title="삭제"
                            >
                              <Trash2 size={20} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {showUploadModal && (
            <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full flex items-center justify-center z-50">
              <div className="relative bg-white rounded-lg shadow-xl p-8 max-w-md w-full">
                <h3 className="text-xl font-semibold text-gray-900 mb-4">
                  {editingTemplate ? "템플릿 수정" : "새 템플릿 업로드"}
                </h3>
                <div className="space-y-4">
                  <div>
                    <label htmlFor="template-name" className="block text-sm font-medium text-gray-700">
                      템플릿 이름
                    </label>
                    <input
                      type="text"
                      id="template-name"
                      className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm"
                      value={newTemplateName}
                      onChange={(e) => setNewTemplateName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="template-description" className="block text-sm font-medium text-gray-700">
                      설명 (선택 사항)
                    </label>
                    <textarea
                      id="template-description"
                      rows={3}
                      className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm"
                      value={newTemplateDescription}
                      onChange={(e) => setNewTemplateDescription(e.target.value)}
                    ></textarea>
                  </div>
                  <div>
                    <label htmlFor="template-file" className="block text-sm font-medium text-gray-700">
                      템플릿 파일 (DOCX, PDF)
                    </label>
                    <input
                      type="file"
                      id="template-file"
                      accept=".docx,.pdf"
                      className="mt-1 block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
                      onChange={handleFileUpload}
                    />
                    {editingTemplate && !newTemplateFile && (
                      <p className="mt-2 text-sm text-gray-500">
                        현재 파일: {editingTemplate.file_name}
                      </p>
                    )}
                  </div>
                </div>
                <div className="mt-6 flex justify-end space-x-3">
                  <button
                    type="button"
                    onClick={handleCloseModal}
                    className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 border border-gray-300 rounded-md hover:bg-gray-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    onClick={editingTemplate ? handleUpdateTemplate : handleSaveTemplate}
                    className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 border border-transparent rounded-md shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
                    disabled={loading}
                  >
                    {loading ? "처리 중..." : editingTemplate ? "템플릿 업데이트" : "템플릿 업로드"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 템플릿 미리보기 및 필드 추가 모달 */}
          {showTemplatePreview && selectedTemplateForFields && (
            <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full flex items-center justify-center z-50">
              <div className="relative bg-white rounded-lg shadow-xl p-6 max-w-6xl w-full max-h-[95vh] overflow-hidden flex flex-col">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-xl font-semibold text-gray-900">
                    템플릿 미리보기 - {selectedTemplateForFields.name}
                  </h3>
                  <div className="flex items-center gap-4">
                    <button
                      onClick={() => setIsDrawingField(!isDrawingField)}
                      className={`px-4 py-2 rounded-lg text-sm font-medium ${
                        isDrawingField 
                          ? 'bg-red-600 text-white hover:bg-red-700' 
                          : 'bg-blue-600 text-white hover:bg-blue-700'
                      }`}
                    >
                      {isDrawingField ? '필드 그리기 취소' : '필드 그리기 시작'}
                    </button>
                    <button
                      onClick={() => setShowTemplatePreview(false)}
                      className="text-gray-400 hover:text-gray-600"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {/* 템플릿 미리보기 영역 (전체 너비) */}
                <div className="bg-gray-100 rounded-lg overflow-hidden flex-1 flex flex-col">
                    {/* 페이지 네비게이션 */}
                    {totalPages > 1 && (
                      <div className="flex items-center justify-center gap-4 p-4 bg-white border-b">
                        <button
                          onClick={() => handlePageChange(currentPage - 1)}
                          disabled={currentPage === 1}
                          className="px-3 py-1 text-sm bg-gray-200 text-gray-700 rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-300"
                        >
                          이전
                        </button>
                        <span className="text-sm text-gray-600">
                          {currentPage} / {totalPages}
                        </span>
                        <button
                          onClick={() => handlePageChange(currentPage + 1)}
                          disabled={currentPage === totalPages}
                          className="px-3 py-1 text-sm bg-gray-200 text-gray-700 rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-300"
                        >
                          다음
                        </button>
                      </div>
                    )}
                    
                    {/* 필드 그리기 모드 안내 */}
                    {isDrawingField && (
                      <div className="bg-blue-50 border-b border-blue-200 p-3">
                        <div className="flex items-center justify-center">
                          <span className="text-sm text-blue-700 font-medium">
                            🖱️ 마우스로 드래그하여 입력받을 영역을 지정하세요
                          </span>
                        </div>
                      </div>
                    )}
                    
                    <div 
                      className="relative w-full cursor-crosshair overflow-auto flex-1"
                      style={{ 
                        minHeight: '800px', // 최소 높이 증가
                        maxHeight: 'calc(100vh - 200px)', // 뷰포트 높이에 맞춰 조정 (더 많은 공간 확보)
                        scrollbarWidth: 'thin',
                        scrollbarColor: '#cbd5e0 #f7fafc',
                        userSelect: 'none', // 텍스트 선택 방지
                        WebkitUserSelect: 'none',
                        MozUserSelect: 'none',
                        msUserSelect: 'none'
                      }}
                      onMouseDown={handleMouseDown}
                      onMouseMove={handleMouseMove}
                      onMouseUp={handleMouseUp}
                      onDragStart={(e) => e.preventDefault()} // 드래그 시작 방지
                    >
                      {/* 템플릿 이미지 */}
                      {templatePreviewUrl && (
                        <img
                          src={allPages[currentPage - 1] || templatePreviewUrl}
                          alt="Template Preview"
                          className="w-full h-auto"
                          style={{ 
                            pointerEvents: 'none',
                            userSelect: 'none',
                            WebkitUserSelect: 'none',
                            MozUserSelect: 'none',
                            msUserSelect: 'none',
                            KhtmlUserSelect: 'none'
                          }}
                          draggable={false}
                          onDragStart={(e) => e.preventDefault()}
                        />
                      )}

                      {/* 기존 필드들 표시 (현재 페이지만) - 실시간 값 표시 */}
                      {templateFields
                        .filter(field => field.page_number === currentPage)
                        .map((field) => (
                        <div
                          key={field.id}
                          className="absolute border border-gray-300 bg-white shadow-sm"
                          style={{
                            left: (field.position_x * 2) + 40, // 2배 스케일 + 여백 오프셋 적용
                            top: (field.position_y * 2) + 40,   // 2배 스케일 + 여백 오프셋 적용
                            width: field.width * 2,      // 2배 스케일 적용
                            height: field.height * 2,    // 2배 스케일 적용
                            zIndex: isDrawingField ? 5 : 10, // 그리기 모드일 때 z-index 낮춤
                            fontSize: `${field.font_size * 2}px`, // 2배 스케일 적용
                            padding: '2px 4px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            pointerEvents: isDrawingField ? 'none' : 'auto' // 그리기 모드일 때 클릭 이벤트 차단
                          }}
                          title={`${field.field_label} (${field.field_name})`}
                        >
                          <span className="text-gray-800 font-medium">
                            {field.default_value || ''}
                          </span>
                        </div>
                      ))}

                      {/* 현재 그리고 있는 필드 영역 */}
                      {isDrawingField && fieldDrawStart && fieldDrawCurrent && (
                        <div
                          className="absolute border-2 border-dashed border-red-500 bg-red-100 bg-opacity-30"
                          style={{
                            left: (Math.min(fieldDrawStart.x, fieldDrawCurrent.x) * 2) + 40, // 2배 스케일 + 여백 오프셋 적용
                            top: (Math.min(fieldDrawStart.y, fieldDrawCurrent.y) * 2) + 40,   // 2배 스케일 + 여백 오프셋 적용
                            width: Math.abs(fieldDrawCurrent.x - fieldDrawStart.x) * 2, // 2배 스케일 적용
                            height: Math.abs(fieldDrawCurrent.y - fieldDrawStart.y) * 2,  // 2배 스케일 적용
                            zIndex: 30, // 기존 필드보다 높은 z-index
                            pointerEvents: 'none' // 그리기 영역은 클릭 이벤트 차단
                          }}
                        />
                      )}
                    </div>
                </div>
              </div>
            </div>
          )}

          {/* 필드 라벨 입력 모달 */}
          {showFieldLabelInput && (
            <div className="fixed inset-0 bg-[#00000066] bg-opacity-50 flex items-center justify-center z-60">
              <div className="bg-white rounded-lg p-6 max-w-md w-full">
                <h3 className="text-lg font-semibold text-gray-900 mb-4">
                  필드 추가
                </h3>
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      필드 이름 *
                    </label>
                    <input
                      type="text"
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                      placeholder="예: 작성자명"
                      onChange={(e) => setNewField(prev => ({ ...prev, field_label: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      필드 ID (data-field-id) *
                    </label>
                    <input
                      type="text"
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                      placeholder="예: party_name, company_reg_no"
                      onChange={(e) => setNewField(prev => ({ ...prev, field_id: e.target.value }))}
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      전자계약에서 자동 매핑에 사용됩니다. 영문과 언더스코어만 사용하세요.
                    </p>
                  </div>
                </div>
                <div className="mt-6 flex justify-end space-x-3">
                  <button
                    onClick={() => setShowFieldLabelInput(false)}
                    className="px-4 py-2 text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200"
                  >
                    취소
                  </button>
                  <button
                    onClick={handleFieldLabelSubmit}
                    className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700"
                  >
                    추가
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 필드 관리 모달 */}
          {showFieldManager && selectedTemplateForFields && (
            <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full flex items-center justify-center z-50">
              <div className="relative bg-white rounded-lg shadow-xl p-8 max-w-4xl w-full max-h-[90vh] overflow-y-auto">
                <div className="flex justify-between items-center mb-6">
                  <h3 className="text-xl font-semibold text-gray-900">
                    필드 관리 - {selectedTemplateForFields.name}
                  </h3>
                  <button
                    onClick={() => setShowFieldManager(false)}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    ✕
                  </button>
                </div>

                <div className="space-y-4">
                  {templateFields.length === 0 ? (
                    <div className="text-center py-8 text-gray-500">
                      등록된 필드가 없습니다. 템플릿 미리보기에서 필드를 그려서 추가하세요.
                    </div>
                  ) : (
                    <div className="grid gap-4">
                      {templateFields.map((field) => (
                        <div key={field.id} className="border rounded-lg p-4 bg-gray-50">
                          <div className="flex justify-between items-start">
                            <div className="flex-1">
                              <div className="flex items-center gap-4">
                                <h4 className="font-medium text-gray-900">{field.field_label}</h4>
                                <span className="text-sm text-gray-500">({field.field_name})</span>
                                <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded">
                                  {field.field_type}
                                </span>
                                {field.is_required && (
                                  <span className="text-xs bg-red-100 text-red-800 px-2 py-1 rounded">
                                    필수
                                  </span>
                                )}
                              </div>
                              <div className="mt-2 text-sm text-gray-600">
                                <span>위치: ({field.position_x}, {field.position_y})</span>
                                <span className="ml-4">크기: {field.width} × {field.height}</span>
                                <span className="ml-4">페이지: {field.page_number}</span>
                                {field.default_value && (
                                  <span className="ml-4">기본값: {field.default_value}</span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => handleDeleteField(field.id)}
                                className="text-red-600 hover:text-red-900"
                                title="삭제"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

        </div>
      </main>
    </div>
  );
}
