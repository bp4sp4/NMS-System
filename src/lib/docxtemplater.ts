import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';

export interface FieldData {
  [key: string]: string | number | boolean;
}

export interface GeneratedDocument {
  document: string; // Base64 encoded document
  filename: string;
  mimeType: string;
}

/**
 * Docxtemplater를 사용하여 Word 문서를 생성합니다.
 * @param templateBuffer - 템플릿 파일의 Buffer
 * @param fieldData - 필드 데이터 객체
 * @returns 생성된 문서의 Buffer
 */
export async function generateDocument(
  templateBuffer: Buffer,
  fieldData: FieldData
): Promise<Buffer> {
  try {
    // Docxtemplater 인스턴스 생성
    const zip = new PizZip(templateBuffer);
    const doc = new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
    });

    // 필드 데이터 설정
    doc.setData(fieldData);

    // 템플릿 렌더링
    doc.render();

    // 결과 문서 생성
    const buf = doc.getZip().generate({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: {
        level: 4,
      },
    });

    return buf;
  } catch (error) {
    console.error('Docxtemplater 오류:', error);
    throw new Error(`문서 생성 실패: ${error instanceof Error ? error.message : '알 수 없는 오류'}`);
  }
}

/**
 * 서버 API를 통해 문서를 생성합니다.
 * @param templateId - 템플릿 ID
 * @param fieldData - 필드 데이터
 * @returns 생성된 문서 정보
 */
export async function generateDocumentViaAPI(
  templateId: string,
  fieldData: FieldData
): Promise<GeneratedDocument> {
  try {
    const response = await fetch('/api/contract-templates/generate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        templateId,
        fieldData,
      }),
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.error || '문서 생성에 실패했습니다.');
    }

    const result = await response.json();
    return result;
  } catch (error) {
    console.error('API 문서 생성 오류:', error);
    throw error;
  }
}

/**
 * Base64 문서를 다운로드합니다.
 * @param base64Document - Base64로 인코딩된 문서
 * @param filename - 파일명
 * @param mimeType - MIME 타입
 */
export function downloadBase64Document(
  base64Document: string,
  filename: string,
  mimeType: string = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
): void {
  try {
    // Base64를 Blob으로 변환
    const byteCharacters = atob(base64Document);
    const byteNumbers = new Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
      byteNumbers[i] = byteCharacters.charCodeAt(i);
    }
    const byteArray = new Uint8Array(byteNumbers);
    const blob = new Blob([byteArray], { type: mimeType });

    // 다운로드 링크 생성
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  } catch (error) {
    console.error('다운로드 오류:', error);
    throw new Error('파일 다운로드에 실패했습니다.');
  }
}

