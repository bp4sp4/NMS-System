// 서비스 카탈로그 데이터

export interface Service {
  id: string;
  title: string;
  description: string;
  category: string;
  duration?: string; // 소요시간 (예: "2~3일 소요")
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
        duration: "2~3일 소요",
      },
      {
        id: "design-landing-page",
        title: "랜딩페이지 제작",
        description: "랜딩페이지 디자인 및 제작 작업 요청",
        category: "design",
        duration: "5~7일 소요",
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
        id: "practical-business-card-online",
        title: "명함(온라인)",
        description: "온라인 명함 제작 및 온라인 명함 디자인 요청",
        category: "practical",
        duration: "2~3일 소요",
      },
 
      {
        id: "practical-business-card-physical",
        title: "명함(실물주문)",
        description: "실물 명함 제작 및 실물 명함 디자인 요청",
        category: "practical",
        duration: "2~3일 소요",
      },
      {
        id: "design-pr-landing-page",
        title: "PR랜딩페이지 제작",
        description: "PR랜딩페이지 디자인 및 제작 작업 요청",
        category: "practical",
        duration: "5~7일 소요",
      },
      {
        id: "practical-data",
        title: "네임카드",
        description: "네임카드 제작 및 네임카드 디자인 요청",
        category: "practical",
        duration: "5~7일 소요",
      },
    ],
  },
  {
    id: "practical-section2",
    title: "경력 에듀바이저가<br/>많이 찾아요",
    services: [
      {
        id: "practical-landing-page",
        title: "랜딩페이지 제작",
        description: "랜딩페이지 디자인 및 제작 작업 요청",
        category: "practical",
        duration: "5~7일 소요",
      },
      {
        id: "practical-certification-manager",
        title: "민간자격증 관리자&코드부여",
        description: "민간자격증 관리 및 운영 지원",
        category: "practical",
      },
    ],
  },
  {
    id: "practical-section3",
    title: "팀관리자가<br/>많이 찾아요",
    services: [
      {
        id: "practical-seo-blog",
        title: "채용 랜딩페이지 이미지 다운로드 OR 수정요청",
        description: "채용 랜딩페이지 이미지 다운로드 및 수정 요청",
        category: "practical",
      },
      {
        id: "practical-recruitment-landing",
        title: "신입직원 CRM/블매일 계정 생성",
        description: "신입직원 CRM/블매일 계정 생성 및 관리 지원",
        category: "practical",
        duration: "1~2일 소요",
      },
      {
        id: "practical-evaluation",
        title: "신입직원 폴라리스 계정",
        description: "신입직원 폴라리스 계정 생성 및 관리 지원",
        category: "practical",
      },
      {
        id: "practical-optimization",
        title: "제휴 PPT",
        description: "제휴 PPT 제작 및 관리 지원",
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
        title: "상담기초",
        description: "상담 기초 업무 교육 지원",
        category: "education",
      },
      {
        id: "education-onboarding",
        title: "교육컨텐츠 기초",
        description: "교육컨텐츠 기초 제작 및 관리 지원",
        category: "education",
      },
      {
        id: "education-mentoring",
        title: "교육컨텐츠 심화",
        description: "교육컨텐츠 심화 제작 및 관리 지원",
        category: "education",
      },
      {
        id: "education-skill",
        title: "사내 예절 ",
        description: "사내 예절 교육 지원",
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
        title: "상담 심화",
        description: "상담 심화 업무 교육 지원",
        category: "education",
      },
      {
        id: "education-leadership",
        title: "마케팅 기초",
        description: "마케팅 기초 제작 및 관리 지원",
        category: "education",
      },
      {
        id: "education-certification",
        title: "마케팅 심화",
        description: "마케팅 심화 제작 및 관리 지원",
        category: "education",
      },
      {
        id: "education-workshop",
        title: "실습(원수사)",
        description: "실습(원수사) 제작 및 관리 지원",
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
        title: "CPC광고",
        description: "CPC광고 제작 및 관리 지원",
        category: "education",
      },
      {
        id: "education-development",
        title: "조직, 직원관리",
        description: "조직, 직원관리 제작 및 관리 지원",
        category: "education",
      },
      {
        id: "education-culture",
        title: "리더십",
        description: "리더십 제작 및 관리 지원",
        category: "education",
      },
      {
        id: "education-strategy",
        title: "채용",
        description: "채용 제작 및 관리 지원",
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
        title: "GA지원실,최적블로그 작성",
        description: "GA지원실,최적블로그 작성 및 관리 지원",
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
        title: "인플루언서 건바이건(비용O)",
        description: "인플루언서 건바이건(비용O) 제작 및 관리 지원",
        category: "marketing",
      },
      {
        id: "marketing-campaign",
        title: "인스타그램 팔로워 구매",
        description: "인스타그램 팔로워 구매 및 관리 지원",
        category: "marketing",
      },
      {
        id: "marketing-analytics",
        title: "광고 소재 승인",
        description: "광고 소재 승인 및 관리 지원",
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
        title: "준최블 임대",
        description: "준최블 임대 및 관리 지원",
        category: "marketing",
      },
      {
        id: "marketing-brand",
        title: "최블 임대",
        description: "최블 임대 및 관리 지원",
        category: "marketing",
      },
      {
        id: "marketing-integration",
        title: "인플루언서 월보장/제휴",
        description: "인플루언서 월보장/제휴 제작 및 관리 지원",
        category: "marketing",
      },
      {
        id: "marketing-partnership",
        title: "광고 계정 초대 (토스, 카카오)",
        description: "광고 계정 초대 (토스, 카카오) 제작 및 관리 지원",
        category: "marketing",
      },
  
    ],
  },
];

