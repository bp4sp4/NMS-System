// 템플릿 파싱 엔진
export interface TemplateVariable {
  name: string;
  type: 'text' | 'date' | 'number' | 'email' | 'phone';
  label: string;
  placeholder?: string;
  required?: boolean;
  options?: string[]; // select 타입의 경우
}

export interface ParsedTemplate {
  content: string;
  variables: TemplateVariable[];
  html: string;
}

// 템플릿에서 변수 추출
export function extractVariables(template: string): string[] {
  const regex = /\{\{([^}]+)\}\}/g;
  const variables: string[] = [];
  let match;
  
  while ((match = regex.exec(template)) !== null) {
    const variableName = match[1].trim();
    if (!variables.includes(variableName)) {
      variables.push(variableName);
    }
  }
  
  return variables;
}

// 변수 타입 자동 감지
export function detectVariableType(variableName: string): TemplateVariable['type'] {
  const name = variableName.toLowerCase();
  
  if (name.includes('date') || name.includes('일자') || name.includes('날짜')) {
    return 'date';
  }
  
  if (name.includes('email') || name.includes('이메일')) {
    return 'email';
  }
  
  if (name.includes('phone') || name.includes('전화') || name.includes('연락처')) {
    return 'phone';
  }
  
  if (name.includes('salary') || name.includes('급여') || name.includes('금액') || name.includes('가격')) {
    return 'number';
  }
  
  return 'text';
}

// 변수 라벨 생성
export function generateVariableLabel(variableName: string): string {
  const name = variableName.toLowerCase();
  
  const labelMap: { [key: string]: string } = {
    'party_name': '계약자 이름',
    'company_name': '회사명',
    'contract_date': '계약일자',
    'workplace': '근무지',
    'salary': '급여',
    'start_date': '시작일',
    'end_date': '종료일',
    'phone': '전화번호',
    'email': '이메일',
    'address': '주소',
    'position': '직책',
    'department': '부서',
    'manager': '담당자',
    'signature': '서명'
  };
  
  return labelMap[name] || variableName.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
}

// 템플릿 파싱
export function parseTemplate(template: string): ParsedTemplate {
  const variables = extractVariables(template);
  
  const templateVariables: TemplateVariable[] = variables.map(variableName => ({
    name: variableName,
    type: detectVariableType(variableName),
    label: generateVariableLabel(variableName),
    required: true,
    placeholder: `${generateVariableLabel(variableName)}을(를) 입력하세요`
  }));
  
  // HTML 변환
  const html = convertToHtml(template, templateVariables);
  
  return {
    content: template,
    variables: templateVariables,
    html
  };
}

// 템플릿을 HTML로 변환
export function convertToHtml(template: string, variables: TemplateVariable[]): string {
  let html = template;
  
  // Markdown 스타일 처리
  html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');
  html = html.replace(/`(.*?)`/g, '<code>$1</code>');
  
  // 줄바꿈 처리
  html = html.replace(/\n/g, '<br>');
  
  // 변수를 입력 필드로 변환
  variables.forEach(variable => {
    const regex = new RegExp(`\\{\\{${variable.name}\\}\\}`, 'g');
    const inputField = generateInputField(variable);
    html = html.replace(regex, inputField);
  });
  
  return html;
}

// 입력 필드 생성
export function generateInputField(variable: TemplateVariable): string {
  const { name, type, placeholder, required } = variable;
  
  const requiredAttr = required ? 'required' : '';
  const placeholderAttr = placeholder ? `placeholder="${placeholder}"` : '';
  
  switch (type) {
    case 'date':
      return `<input type="date" name="${name}" ${requiredAttr} ${placeholderAttr} class="template-input template-date" />`;
    
    case 'email':
      return `<input type="email" name="${name}" ${requiredAttr} ${placeholderAttr} class="template-input template-email" />`;
    
    case 'phone':
      return `<input type="tel" name="${name}" ${requiredAttr} ${placeholderAttr} class="template-input template-phone" />`;
    
    case 'number':
      return `<input type="number" name="${name}" ${requiredAttr} ${placeholderAttr} class="template-input template-number" />`;
    
    default:
      return `<input type="text" name="${name}" ${requiredAttr} ${placeholderAttr} class="template-input template-text" />`;
  }
}

// 템플릿 렌더링 (React 컴포넌트용)
export function renderTemplate(template: string, data: { [key: string]: string }): string {
  let rendered = template;
  
  // 변수 치환 (하이라이트 기능 포함)
  Object.keys(data).forEach(key => {
    const regex = new RegExp(`\\{\\{${key}\\}\\}`, 'g');
    const value = data[key];
    
    if (value && value.trim()) {
      // 입력된 값이 있으면 하이라이트 처리
      const highlightedValue = `<span class="highlighted-variable" data-variable="${key}" style="background-color: #3b82f6; color: white; padding: 2px 4px; border-radius: 3px; font-weight: bold;">${value}</span>`;
      rendered = rendered.replace(regex, highlightedValue);
    } else {
      // 입력된 값이 없으면 원래 변수명 표시
      rendered = rendered.replace(regex, `{{${key}}}`);
    }
  });
  
  // Markdown 스타일 처리
  rendered = rendered.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  rendered = rendered.replace(/\*(.*?)\*/g, '<em>$1</em>');
  rendered = rendered.replace(/`(.*?)`/g, '<code>$1</code>');
  
  // 줄바꿈 처리
  rendered = rendered.replace(/\n/g, '<br>');
  
  return rendered;
}

// 폼 데이터 추출
export function extractFormData(form: HTMLFormElement): { [key: string]: string } {
  const formData = new FormData(form);
  const data: { [key: string]: string } = {};
  
  for (const [key, value] of formData.entries()) {
    data[key] = value as string;
  }
  
  return data;
}

// 템플릿 유효성 검사
export function validateTemplate(template: string): { isValid: boolean; errors: string[] } {
  const errors: string[] = [];
  
  // 빈 템플릿 체크
  if (!template.trim()) {
    errors.push('템플릿 내용이 비어있습니다.');
  }
  
  // 변수 구문 체크 (중복 변수명 체크 제거)
  const variableRegex = /\{\{([^}]+)\}\}/g;
  let match;
  
  while ((match = variableRegex.exec(template)) !== null) {
    const variableName = match[1].trim();
    
    if (!variableName) {
      errors.push('빈 변수명이 있습니다: {{}}');
    }
    // 중복 변수명 체크 제거 - 같은 변수를 여러 번 사용할 수 있음
  }
  
  return {
    isValid: errors.length === 0,
    errors
  };
}

