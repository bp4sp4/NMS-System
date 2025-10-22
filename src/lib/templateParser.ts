// 템플릿 파싱 엔진
export interface TemplateVariable {
  name: string;
  type: 'text' | 'date' | 'number' | 'email' | 'phone' | 'select';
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
  
  // worker_signature는 입력 필드로 생성하지 않음
  if (name === 'worker_signature') {
    return 'text'; // 타입은 text지만 라벨이 없어서 필드 생성 안됨
  }
  
  // 날짜 관련 변수들 (year, month, day는 text로 처리하되 특별한 처리를 위해 'date' 타입 유지)
  if (name.includes('date') || name.includes('일자') || name.includes('날짜') || 
      name === 'year' || name === 'month' || name === 'day' ||
      name.includes('년') || name.includes('월') || name.includes('일')) {
    return 'date';
  }
  
  if (name.includes('email') || name.includes('이메일')) {
    return 'email';
  }
  
  if (name.includes('phone') || name.includes('전화') || name.includes('연락처')) {
    return 'phone';
  }
  
  if (name.includes('salary') || name.includes('급여') || name.includes('금액') || name.includes('가격') || name === 'basic_salary') {
    return 'number';
  }
  
  // over_time은 선택 타입으로 처리
  if (name === 'over_time') {
    return 'select';
  }
  
  return 'text';
}

// 변수 라벨 생성
export function generateVariableLabel(variableName: string): string {
  const name = variableName.toLowerCase();
  
  // worker_signature는 입력 필드로 생성하지 않음
  if (name === 'worker_signature') {
    return ''; // 빈 라벨로 필드 생성 방지
  }
  
  const labelMap: { [key: string]: string } = {
    'name': '이름',
    'party_name': '이름',
    'company_name': '회사명',
    'contract_date': '계약일자',
    'salary': '급여',
    'basic_salary': '기본급',
    'start_date': '시작일',
    'end_date': '종료일',
    'phone': '전화번호',
    'email': '이메일',
    'address': '주소',
    'position': '직책',
    'department': '부서',
    'signature': '서명',
    'worker_name': '근로자 이름',
    'employer_name': '사용자 이름',
    'employee_name': '근로자 이름',
    'user_name': '사용자 이름',
    'company_address': '회사 주소',
    'worker_address': '근로자 주소',
    'contract_period': '계약 기간',
    'work_hours': '근무 시간',
    'overtime_hours': '연장 근무 시간',
    'holiday_work': '휴일 근무',
    'night_work': '야간 근무',
    'annual_leave': '연차',
    'sick_leave': '병가',
    'maternity_leave': '출산 휴가',
    'paternity_leave': '육아 휴가',
    'notice_period': '퇴사 예고 기간',
    'probation_period': '수습 기간',
    'benefits': '복리후생',
    'insurance': '보험',
    'pension': '연금',
    'health_insurance': '건강보험',
    'employment_insurance': '고용보험',
    'industrial_accident_insurance': '산재보험',
    'national_pension': '국민연금',
    // 영어 변수들을 한글로 매핑
    'year': '년도',
    'month': '월',
    'day': '일',
    'workplace': '담당업무',
    'work_place': '담당업무',
    'work_location': '근무지',
    'job_title': '직책',
    'job_position': '직책',
    'work_type': '근무 형태',
    'employment_type': '고용 형태',
    'contract_type': '계약 형태',
    'work_schedule': '근무 일정',
    'working_hours': '근무 시간',
    'overtime': '연장 근무',
    'holiday': '휴일',
    'vacation': '휴가',
    'leave': '휴가',
    'holiday_overtime_hours': '고정',
    'over_time': '연장/야간/휴일',
    'meal_allowance': '식대',
    'position_allowance': '직책수당',
    'total_salary': '합계',
    'total__salary': '합계',
    'birth_date': '생년월일',
    'ceo_name': '사용자이름',
    'party_address': '주소',
    'benefit': '복리후생',
    'wage': '임금',
    'payment': '지급',
    'bonus': '상여금',
    'allowance': '수당',
    'deduction': '공제',
    'tax': '세금',
    'social_security': '사회보험',
    'pension_insurance': '연금보험',
    'health_care': '건강보험',
    'unemployment': '실업보험',
    'worker_compensation': '산재보험',
    'probation': '수습',
    'trial': '수습',
    'termination': '해고',
    'resignation': '퇴사',
    'notice': '예고',
    'period': '기간',
    'duration': '기간',
    'term': '기간',
    'condition': '조건',
    'requirement': '요구사항',
    'obligation': '의무',
    'responsibility': '책임',
    'duty': '업무',
    'task': '업무',
    'role': '역할',
    'function': '기능',
    'skill': '기술',
    'experience': '경험',
    'qualification': '자격',
    'performance': '성과',
    'evaluation': '평가',
    'review': '검토',
    'assessment': '평가',
    'appraisal': '평가',
    'promotion': '승진',
    'career': '경력',
    'professional': '전문가',
    'expert': '전문가',
    'specialist': '전문가',
    'consultant': '컨설턴트',
    'advisor': '어드바이저',
    'manager': '관리자',
    'supervisor': '감독자',
    'director': '이사',
    'executive': '임원',
    'officer': '임원',
    'staff': '직원',
    'employee': '근로자',
    'worker': '근로자',
    'personnel': '인사',
    'human_resources': '인사',
    'hr': '인사',
    'recruitment': '채용',
    'hiring': '채용',
    'employment': '고용',
    'job': '직업',
    'occupation': '직업',
    'profession': '직업',
    'career_path': '경력 경로',
    'growth': '성장',
    'advancement': '발전',
    'progress': '진보',
    'improvement': '개선',
    'enhancement': '향상',
    'development': '개발',
    'training': '교육',
    'learning': '학습',
    'education': '교육',
    'skill_development': '기술 개발',
    'professional_development': '전문성 개발',
    'career_development': '경력 개발',
    'personal_development': '개인 개발',
    'team_development': '팀 개발',
    'organization_development': '조직 개발',
    'company_development': '회사 개발',
    'business_development': '사업 개발',
    'market_development': '시장 개발',
    'product_development': '제품 개발',
    'service_development': '서비스 개발',
    'technology_development': '기술 개발',
    'innovation': '혁신',
    'creativity': '창의성',
    'initiative': '주도권',
    'leadership': '리더십',
    'management': '관리',
    'administration': '행정',
    'operation': '운영',
    'execution': '실행',
    'implementation': '구현',
    'delivery': '전달',
    'service': '서비스',
    'customer_service': '고객 서비스',
    'client_service': '클라이언트 서비스',
    'support': '고객지원',
    'assistance': '도움',
    'help': '도움',
    'guidance': '지도',
    'direction': '방향',
    'instruction': '지시',
    'order': '명령',
    'command': '명령',
    'request': '요청',
    'demand': '요구',
    
    'specification': '명세',
    'criteria': '기준',
    'measure': '측정',
    'metric': '지표',
    'kpi': '핵심 성과 지표',
    'goal': '목표',
    'objective': '목표',
    'target': '목표',
    'aim': '목표',
    'purpose': '목적',
    'mission': '미션',
    'vision': '비전',
    'principle': '원칙',
    'policy': '정책',
    'rule': '규칙',
    'regulation': '규정',
    'law': '법률',
    'legal': '법적',
    'compliance': '준수',
    'conformity': '적합성',
    'adherence': '준수',
    'following': '따르기',
    'obeying': '따르기',
    'respecting': '존중',
    'honoring': '존중',
    'maintaining': '유지',
    'keeping': '유지',
    'preserving': '보존',
    'protecting': '보호',
    'securing': '보안',
    'safety': '안전',
    'security': '보안',
    'privacy': '개인정보',
    'confidentiality': '기밀',
    'secrecy': '비밀',
    'disclosure': '공개',
    'transparency': '투명성',
    'openness': '개방성',
    'communication': '소통',
    'collaboration': '협력',
    'cooperation': '협력',
    'partnership': '파트너십',
    'relationship': '관계',
    'connection': '연결',
    'bond': '유대',
    'trust': '신뢰',
    'reliability': '신뢰성',
    'dependability': '의존성',
    'consistency': '일관성',
    'stability': '안정성',
    'continuity': '연속성',
    'sustainability': '지속가능성',
    'durability': '내구성',
    'longevity': '장수',
    'permanence': '영구성',
    'temporary': '임시',
    'permanent': '영구',
    'fixed': '고정',
    'flexible': '유연',
    'adaptable': '적응 가능',
    'adjustable': '조정 가능',
    'modifiable': '수정 가능',
    'changeable': '변경 가능',
    'variable': '변수',
    'constant': '상수',
    'stable': '안정',
    'unstable': '불안정',
    'volatile': '변동성',
    'fluctuating': '변동',
    'changing': '변화',
    'evolving': '진화',
    'developing': '발전',
    'growing': '성장',
    'expanding': '확장',
    'scaling': '확장',
    'increasing': '증가',
    'decreasing': '감소',
    'reducing': '감소',
    'minimizing': '최소화',
    'maximizing': '최대화',
    'optimizing': '최적화',
    'improving': '개선',
    'enhancing': '향상',
    'upgrading': '업그레이드',
    'updating': '업데이트',
    'modernizing': '현대화',
    'digitizing': '디지털화',
    'automating': '자동화',
    'streamlining': '간소화',
    'simplifying': '단순화',
    'complicating': '복잡화',
    'complexity': '복잡성',
    'simplicity': '단순성',
    'ease': '쉬움',
    'difficulty': '어려움',
    'challenge': '도전',
    'opportunity': '기회',
    'possibility': '가능성',
    'potential': '잠재력',
    'capability': '능력',
    'ability': '능력',
    
    'talent': '재능',
    'gift': '재능',
    'strength': '강점',
    'weakness': '약점',
    'advantage': '장점',
    'disadvantage': '단점',
    
    'expense': '비용',
    'investment': '투자',
    'return': '수익',
    'profit': '이익',
    'loss': '손실',
    'gain': '이득',
    'value': '가치',
    'worth': '가치',
    'price': '가격',
    'cost': '비용',
    'fee': '수수료',
    'charge': '요금',
    'rate': '요율',
    'percentage': '백분율',
    'ratio': '비율',
    'proportion': '비율',
    'fraction': '분수',
    'decimal': '소수',
    'integer': '정수',
    'number': '숫자',
    'digit': '자릿수',
    'figure': '숫자',
    'statistic': '통계',
    'data': '데이터',
    'information': '정보',
    'knowledge': '지식',
    'wisdom': '지혜',
    'intelligence': '지능',
    'smart': '똑똑한',
    'clever': '영리한',
    'wise': '현명한',
    'intelligent': '지능적인',
    'brilliant': '훌륭한',
    'excellent': '우수한',
    'outstanding': '뛰어난',
    'exceptional': '예외적인',
    'extraordinary': '비범한',
    'remarkable': '놀라운',
    'amazing': '놀라운',
    'incredible': '믿을 수 없는',
    'unbelievable': '믿을 수 없는',
    'fantastic': '환상적인',
    'wonderful': '훌륭한',
    'great': '훌륭한',
    'good': '좋은',
    'bad': '나쁜',
    'terrible': '끔찍한',
    'awful': '끔찍한',
    'horrible': '끔찍한',
    'disgusting': '역겨운',
    'repulsive': '혐오스러운',
    'offensive': '공격적인',
    'aggressive': '공격적인',
    'hostile': '적대적인',
    'friendly': '친근한',
    'kind': '친절한',
    'nice': '좋은',
    'pleasant': '유쾌한',
    'enjoyable': '즐거운',
    'fun': '재미있는',
    'entertaining': '재미있는',
    'interesting': '흥미로운',
    'boring': '지루한',
    'dull': '둔한',
    'monotonous': '단조로운',
    'repetitive': '반복적인',
    'routine': '일상적인',
    'regular': '정기적인',
    'irregular': '불규칙적인',
    'abnormal': '비정상적인',
    'normal': '정상적인',
    'typical': '전형적인',
    'standard': '표준적인',
    'average': '평균적인',
    'common': '일반적인',
    'uncommon': '일반적이지 않은',
    'rare': '희귀한',
    'unique': '독특한',
    'special': '특별한',
    'particular': '특정한',
    'specific': '구체적인',
    'general': '일반적인',
    'broad': '넓은',
    'narrow': '좁은',
    'wide': '넓은',
    'deep': '깊은',
    'shallow': '얕은',
    'high': '높은',
    'low': '낮은',
    'tall': '키가 큰',
    'long': '긴',
    'short': '짧은',
    'big': '큰',
    'small': '작은',
    'large': '큰',
    'tiny': '아주 작은',
    'huge': '거대한',
    'enormous': '거대한',
    'massive': '거대한',
    'giant': '거대한',
    'miniature': '미니어처',
    'microscopic': '현미경적인',
    'invisible': '보이지 않는',
    'visible': '보이는',
    'transparent': '투명한',
    'opaque': '불투명한',
    'clear': '명확한',
    'unclear': '불명확한',
    'vague': '모호한',
    'precise': '정확한',
    'accurate': '정확한',
    'exact': '정확한',
    'correct': '올바른',
    'right': '맞는',
    'wrong': '틀린',
    'incorrect': '틀린',
    'false': '거짓',
    'true': '참',
    'real': '실제',
    'fake': '가짜',
    'artificial': '인공적인',
    'natural': '자연적인',
    'organic': '유기적인',
    'synthetic': '합성적인',
    'man_made': '인공적인',
    'hand_made': '수제의',
    'machine_made': '기계 제작의',
    'automated': '자동화된',
    'manual': '수동의',
    'automatic': '자동의',
    'semi_automatic': '반자동의',
    'fully_automatic': '완전 자동의',
    'partially_automatic': '부분 자동의',
    'completely_automatic': '완전 자동의',
    'totally_automatic': '완전 자동의',
    'entirely_automatic': '완전 자동의',
    'wholly_automatic': '완전 자동의',
    'fully_manual': '완전 수동의',
    'partially_manual': '부분 수동의',
    'completely_manual': '완전 수동의',
    'totally_manual': '완전 수동의',
    'entirely_manual': '완전 수동의',
    'wholly_manual': '완전 수동의'
  };
  
  return labelMap[name] || variableName.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
}

// 템플릿 파싱
export function parseTemplate(template: string): ParsedTemplate {
  const variables = extractVariables(template);
  
  // worker_signature는 입력 필드로 생성하지 않음
  const filteredVariables = variables.filter(variableName => 
    variableName.toLowerCase() !== 'worker_signature'
  );
  
  const templateVariables: TemplateVariable[] = filteredVariables.map(variableName => {
    const type = detectVariableType(variableName);
    const baseVariable = {
      name: variableName,
      type,
      label: generateVariableLabel(variableName),
      required: true,
      placeholder: `${generateVariableLabel(variableName)}을(를) 입력하세요`
    };
    
    // over_time 변수에 옵션 추가
    if (variableName === 'over_time') {
      return {
        ...baseVariable,
        options: ['연장', '야간', '휴일']
      };
    }
    
    return baseVariable;
  });
  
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

