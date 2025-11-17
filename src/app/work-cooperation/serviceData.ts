// 서비스 카탈로그 데이터

export interface Service {
  id: string;
  title: string;
  description: string;
  category: string;
}

export interface ServiceSection {
  id: string;
  title: string;
  services: Service[];
}

// 서비스 카탈로그 섹션 데이터
export const mainSections: ServiceSection[] = [
  {
    id: "section1",
    title: "신입 에듀바이저가<br/>많이 찾아요",
    services: [
      {
        id: "design-business-card",
        title: "명함 디자인",
        description: "영업용 명함 디자인 작업 요청",
        category: "design",
      },
      {
        id: "design-landing-page",
        title: "랜딩페이지 제작",
        description: "랜딩페이지 디자인 및 제작 작업 요청",
        category: "design",
      },
      {
        id: "design-logo",
        title: "로고 디자인",
        description: "브랜드 로고, 아이콘 디자인 작업 요청",
        category: "design",
      },
      {
        id: "design-brand-logo",
        title: "브랜드 로고",
        description: "브랜드 아이덴티티를 위한 로고 디자인 요청",
        category: "design",
      },
    ],
  },
  {
    id: "section2",
    title: "경력 에듀바이저가<br/>많이 찾아요",
    services: [
      {
        id: "design-online-card",
        title: "온라인 명함 제작",
        description: "디지털 명함 제작 및 온라인 명함 디자인 요청",
        category: "design",
      },
      {
        id: "design-logo-variation",
        title: "로고 변형 디자인",
        description: "로고의 다양한 변형 및 응용 디자인 요청",
        category: "design",
      },
      {
        id: "design-card-set",
        title: "명함 세트 디자인",
        description: "팀 단위 명함 세트 디자인 작업 요청",
        category: "design",
      },
      {
        id: "design-logo-card",
        title: "로고+명함 패키지",
        description: "로고와 명함을 함께 디자인하는 패키지 요청",
        category: "design",
      },
    ],
  },
  {
    id: "section3",
    title: "팀관리자가<br/>많이 찾아요",
    services: [
      {
        id: "design-corporate-logo",
        title: "법인 로고 디자인",
        description: "법인 브랜드 로고 디자인 작업 요청",
        category: "design",
      },
      {
        id: "design-executive-card",
        title: "임원 명함 디자인",
        description: "임원진용 프리미엄 명함 디자인 요청",
        category: "design",
      },
      {
        id: "design-logo-guideline",
        title: "로고 가이드라인",
        description: "로고 사용 가이드라인 및 매뉴얼 제작 요청",
        category: "design",
      },
      {
        id: "design-card-template",
        title: "명함 템플릿 제작",
        description: "표준 명함 템플릿 제작 및 관리 요청",
        category: "design",
      },
    ],
  },
];

// 실무지원 섹션 데이터
export const practicalSections: ServiceSection[] = [
  {
    id: "practical-section1",
    title: "신입 에듀바이저가<br/>많이 찾아요",
    services: [
      {
        id: "practical-document",
        title: "문서 작성 지원",
        description: "업무 문서 작성 및 정리 지원",
        category: "practical",
      },
      {
        id: "practical-data",
        title: "데이터 분석",
        description: "업무 데이터 분석 및 정리 지원",
        category: "practical",
      },
      {
        id: "practical-report",
        title: "보고서 작성",
        description: "업무 보고서 작성 지원",
        category: "practical",
      },
      {
        id: "practical-process",
        title: "업무 프로세스 개선",
        description: "업무 프로세스 개선 및 최적화 지원",
        category: "practical",
      },
    ],
  },
  {
    id: "practical-section2",
    title: "경력 에듀바이저가<br/>많이 찾아요",
    services: [
      {
        id: "practical-strategy",
        title: "전략 수립 지원",
        description: "업무 전략 수립 및 계획 지원",
        category: "practical",
      },
      {
        id: "practical-system",
        title: "시스템 구축",
        description: "업무 시스템 구축 및 개선 지원",
        category: "practical",
      },
      {
        id: "practical-training",
        title: "업무 교육",
        description: "팀원 대상 업무 교육 및 세미나 지원",
        category: "practical",
      },
      {
        id: "practical-consulting",
        title: "업무 컨설팅",
        description: "업무 관련 전문 컨설팅 지원",
        category: "practical",
      },
    ],
  },
  {
    id: "practical-section3",
    title: "팀관리자가<br/>많이 찾아요",
    services: [
      {
        id: "practical-management",
        title: "팀 관리 지원",
        description: "팀 운영 및 관리 시스템 구축 지원",
        category: "practical",
      },
      {
        id: "practical-kpi",
        title: "KPI 설정",
        description: "팀 KPI 설정 및 관리 지원",
        category: "practical",
      },
      {
        id: "practical-evaluation",
        title: "성과 평가",
        description: "팀 성과 평가 시스템 구축 지원",
        category: "practical",
      },
      {
        id: "practical-optimization",
        title: "업무 최적화",
        description: "전체 업무 프로세스 최적화 지원",
        category: "practical",
      },
    ],
  },
];

// 교육지원 섹션 데이터
export const educationSections: ServiceSection[] = [
  {
    id: "education-section1",
    title: "신입 에듀바이저가<br/>많이 찾아요",
    services: [
      {
        id: "education-basic",
        title: "기초 교육",
        description: "신입사원 기초 업무 교육 지원",
        category: "education",
      },
      {
        id: "education-onboarding",
        title: "온보딩 프로그램",
        description: "신입사원 온보딩 프로그램 지원",
        category: "education",
      },
      {
        id: "education-mentoring",
        title: "멘토링",
        description: "신입사원 멘토링 프로그램 지원",
        category: "education",
      },
      {
        id: "education-skill",
        title: "기술 교육",
        description: "업무 필수 기술 교육 지원",
        category: "education",
      },
    ],
  },
  {
    id: "education-section2",
    title: "경력 에듀바이저가<br/>많이 찾아요",
    services: [
      {
        id: "education-advanced",
        title: "고급 교육",
        description: "경력자 대상 고급 업무 교육 지원",
        category: "education",
      },
      {
        id: "education-leadership",
        title: "리더십 교육",
        description: "리더십 및 관리 역량 교육 지원",
        category: "education",
      },
      {
        id: "education-certification",
        title: "자격증 지원",
        description: "업무 관련 자격증 취득 지원",
        category: "education",
      },
      {
        id: "education-workshop",
        title: "워크샵",
        description: "전문 워크샵 및 세미나 지원",
        category: "education",
      },
    ],
  },
  {
    id: "education-section3",
    title: "팀관리자가<br/>많이 찾아요",
    services: [
      {
        id: "education-team",
        title: "팀 교육",
        description: "전체 팀 대상 교육 프로그램 지원",
        category: "education",
      },
      {
        id: "education-development",
        title: "인재 개발",
        description: "팀원 인재 개발 프로그램 지원",
        category: "education",
      },
      {
        id: "education-culture",
        title: "조직 문화 교육",
        description: "조직 문화 및 가치 교육 지원",
        category: "education",
      },
      {
        id: "education-strategy",
        title: "교육 전략",
        description: "팀 교육 전략 수립 및 실행 지원",
        category: "education",
      },
    ],
  },
];

// 마케팅지원 섹션 데이터
export const marketingSections: ServiceSection[] = [
  {
    id: "marketing-section1",
    title: "신입 에듀바이저가<br/>많이 찾아요",
    services: [
      {
        id: "marketing-sns",
        title: "SNS 마케팅",
        description: "소셜미디어 마케팅 전략 및 실행 지원",
        category: "marketing",
      },
      {
        id: "marketing-content",
        title: "콘텐츠 제작",
        description: "마케팅 콘텐츠 제작 및 기획 지원",
        category: "marketing",
      },
      {
        id: "marketing-promotion",
        title: "프로모션 기획",
        description: "이벤트 및 프로모션 기획 지원",
        category: "marketing",
      },
      {
        id: "marketing-branding",
        title: "브랜딩",
        description: "개인 브랜딩 및 포지셔닝 지원",
        category: "marketing",
      },
    ],
  },
  {
    id: "marketing-section2",
    title: "경력 에듀바이저가<br/>많이 찾아요",
    services: [
      {
        id: "marketing-strategy",
        title: "마케팅 전략",
        description: "종합 마케팅 전략 수립 지원",
        category: "marketing",
      },
      {
        id: "marketing-campaign",
        title: "캠페인 기획",
        description: "마케팅 캠페인 기획 및 실행 지원",
        category: "marketing",
      },
      {
        id: "marketing-analytics",
        title: "마케팅 분석",
        description: "마케팅 성과 분석 및 개선 지원",
        category: "marketing",
      },
      {
        id: "marketing-digital",
        title: "디지털 마케팅",
        description: "디지털 마케팅 전략 및 실행 지원",
        category: "marketing",
      },
    ],
  },
  {
    id: "marketing-section3",
    title: "팀관리자가<br/>많이 찾아요",
    services: [
      {
        id: "marketing-team",
        title: "팀 마케팅",
        description: "팀 단위 마케팅 전략 수립 지원",
        category: "marketing",
      },
      {
        id: "marketing-brand",
        title: "브랜드 마케팅",
        description: "조직 브랜드 마케팅 전략 지원",
        category: "marketing",
      },
      {
        id: "marketing-partnership",
        title: "파트너십",
        description: "마케팅 파트너십 구축 지원",
        category: "marketing",
      },
      {
        id: "marketing-integration",
        title: "통합 마케팅",
        description: "전체 마케팅 활동 통합 관리 지원",
        category: "marketing",
      },
    ],
  },
];

