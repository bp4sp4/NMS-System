"use client";

import { useAuth } from "@/components/AuthContext";
import { useRouter, useParams } from "next/navigation";
import { useEffect, useState } from "react";
import Header from "@/components/Navigation";
import { Plus, X, ExternalLink, Eye } from "lucide-react";
import { ThemeWrapper } from "@/components/ThemeWrapper";
import { createWorkCooperationRequest } from "@/lib/workCooperation";
import { logger } from "@/lib/logger";
import { getUsers } from "@/lib/workCooperation";
import styles from "../page.module.css";

// 서비스 데이터 (메인 페이지와 동일)
const services = [

  {
    id: "practical-business-card-online",
    title: "명함(온라인)",
    description: "온라인 명함 제작 및 온라인 명함 디자인 요청",
    detailDescription: "온라인 명함 제작 서비스는 디지털 환경에 최적화된 온라인 명함을 제작해드립니다. 링크 공유 등 디지털 기능을 활용한 현대적인 명함을 제공합니다.",
    whenNeeded: [
      "디지털 명함이 필요하고 이메일 서명이나 SNS 프로필에 사용하고 싶을 때",
      "온라인에서 명함을 쉽게 공유하고 싶고 링크나 이메일로 연락처를 전달하고 싶을 때",
      "전문적인 온라인 명함 제작이 필요하고 브랜드 이미지를 일관되게 유지하고 싶을 때",
      "인쇄 비용 없이 환경 친화적인 디지털 명함을 원할 때",
      "다양한 디지털 플랫폼에서 활용할 수 있는 고품질 명함이 필요할 때",
    ],
    expectedEffects: [
      {
        image: "/images/work-cop/money.png",
        title: "비용 절감",
        description: "인쇄 비용 없이 디지털 명함으로 비용 절감",
      },
      {
        image: "/images/work-cop/leaf.png",
        title: "환경 친화적",
        description: "종이 사용 없이 친환경적인 명함 제공",
      },
     
      {
        image: "/images/work-cop/camera.png",
        title: "다양한 미디어",
        description: "영상, 이미지 등 다양한 콘텐츠 포함 가능",
      },
      {
        image: "/images/work-cop/user.png",
        title: "접근성 향상",
        description: "언제 어디서나 접근 가능한 명함",
      },
      {
        image: "/images/work-cop/brand.png",
        title: "브랜드 강화",
        description: "전문적인 디지털 이미지로 브랜드 강화",
      },
   
      {
        image: "/images/work-cop/export.png",
        title: "무제한 배포",
        description: "제한 없이 무제한으로 배포 가능",
      },
    ],
    features: [
      {
        image: "/images/work-cop/hand.png",
        title: "맞춤형 결과물 제공",
        subtitle: "영업 효율을 높이는 맞춤형 결과물을 제공합니다.",
      },
      {
        image: "/images/work-cop/gift.png",
        title: "무료 서비스",
        subtitle: "영업단을 위한 무료 디자인 서비스예요.",
      },
    ],
    featuresMainText: "간편하게 시작해요",
    requiredInputs: [
      {
        icon: "/images/work-cop/name.png",
        label: "이름",
      },
      {
        icon: "/images/work-cop/phone.png",
        label: "연락처",
      },
      {
        icon: "/images/work-cop/email.png",
        label: "이메일",
      },
    ],
    detailedContents: {
      description: "온라인 명함 제작 서비스는 디지털 환경에 최적화된 전문적인 명함을 제공합니다.<br/>필수 정보를 입력해주시면 브랜드 아이덴티티에 맞는 맞춤형 디지털 명함을 제작해드립니다.<br/> 회사 로고와 브랜드 컬러를 반영하여 일관된 브랜드 이미지를 유지할 수 있으며<br/> 이메일, SNS, 웹사이트 등 다양한 디지털 플랫폼에서 활용 가능한 고품질 명함을 제공합니다.",
      conditions: [
        "제작 기간: 1일 소요 (평일 기준, 급한 경우 협의 가능)",
        "제공 형식: 디지털 파일 (PNG 300DPI, PDF 벡터, JPG 고해상도)",
        "사용 범위: 이메일, SNS, 웹사이트, 프레젠테이션 등 자유롭게 활용 가능",
        "해상도: 인쇄 품질 보장 (300 DPI 이상)",
      ],
    },
    fileFormats: [
      {
        format: "PNG",
        resolution: "300 DPI",
        description: "고해상도 이미지 파일, 인쇄 및 온라인 사용 가능",
      },
      {
        format: "PDF",
        resolution: "벡터 기반",
        description: "확대/축소 시 품질 손실 없는 벡터 파일",
      },
      {
        format: "JPG",
        resolution: "300 DPI",
        description: "일반적인 이미지 형식, 용량 최적화",
      },
    ],
    faq: [
      {
        question: "온라인 명함은 어떻게 사용하나요?",
        answer: "제공된 디지털 파일을 이메일, 메신저, SNS 등을 통해 공유하거나, 웹사이트나 앱에 업로드하여 사용할 수 있습니다.",
      },
      {
        question: "인쇄용으로도 사용 가능한가요?",
        answer: "네, 300 DPI 고해상도로 제공되므로 인쇄용으로도 사용 가능합니다. 다만 인쇄 전 색상 확인을 권장합니다.",
      },
      {
        question: "제작 기간이 얼마나 걸리나요?",
        answer: "일반적으로 1일 내에 완료되며, 급한 경우 담당자와 협의하여 우선 처리할 수 있습니다.",
      },
    ],
  },
  {
    id: "design-landing-page",
    title: "랜딩페이지 제작",
    description: "랜딩페이지 디자인 및 제작 작업 요청",
    detailDescription: "랜딩페이지 제작 서비스는 효과적인 마케팅과 고객 유도를 위한 전문적인 랜딩페이지를 디자인하고 제작해드립니다. 사용자 경험을 고려한 반응형 디자인으로 전환율을 높이는 랜딩페이지를 제공합니다.",
    landingPageUrls: [
      "https://korhrd-landing.vercel.app/",
      "https://landingkorhrd.vercel.app/"
    ],
    whenNeeded: [
      "신규 서비스나 제품을 홍보할 때",
      "마케팅 캠페인을 위한 랜딩페이지가 필요할 때",
      "온라인 고객 유도가 필요할 때",
      "전문적인 랜딩페이지 제작이 필요한 경우",
    ],
  },
  {
    id: "practical-landing-page",
    title: "랜딩페이지 제작",
    description: "랜딩페이지 디자인 및 제작 작업 요청",
    detailDescription: "랜딩페이지 제작 서비스는 효과적인 마케팅과 고객 유도를 위한 전문적인 랜딩페이지를 디자인하고 제작해드립니다. 사용자 경험을 고려한 반응형 디자인으로 전환율을 높이는 랜딩페이지를 제공합니다.",
    landingPageUrls: [
      "https://korhrd-landing.vercel.app/",
      "https://landingkorhrd.vercel.app/"
    ],
    whenNeeded: [
      "신규 서비스나 제품을 홍보할 때",
      "마케팅 캠페인을 위한 랜딩페이지가 필요할 때",
      "온라인 고객 유도가 필요할 때",
      "전문적인 랜딩페이지 제작이 필요한 경우",
    ],
  },
  {
    id: "design-pr-landing-page",
    title: "PR랜딩페이지 제작",
    description: "PR랜딩페이지 디자인 및 제작 작업 요청",
    detailDescription: "PR랜딩페이지 제작 서비스는 효과적인 마케팅과 고객 유도를 위한 전문적인 PR랜딩페이지를 디자인하고 제작해드립니다. 사용자 경험을 고려한 반응형 디자인으로 전환율을 높이는 PR랜딩페이지를 제공합니다.",
    landingPageUrls: [
      "https://korhrd-landing.vercel.app/",
      "https://landingkorhrd.vercel.app/"
    ],
    whenNeeded: [
      "PR 캠페인을 위한 랜딩페이지가 필요할 때",
      "홍보 및 마케팅을 위한 랜딩페이지가 필요할 때",
      "온라인 고객 유도가 필요할 때",
      "전문적인 PR랜딩페이지 제작이 필요한 경우",
    ],
  },
  {
    id: "design-logo-renewal",
    title: "로고 리뉴얼",
    description: "기존 로고 개선 및 리뉴얼 작업 요청",
    detailDescription: "로고 리뉴얼 서비스는 기존 로고를 개선하고 현대적인 느낌으로 업데이트해드립니다. 브랜드의 변화와 성장을 반영한 새로운 로고를 제작합니다.",
    whenNeeded: [
      "기존 로고가 시대에 뒤처져 보일 때",
      "브랜드 이미지 개선이 필요할 때",
      "로고 현대화가 필요한 경우",
      "전문적인 리뉴얼 작업이 필요한 경우",
    ],
  },
  {
    id: "design-card-renewal",
    title: "명함 리뉴얼",
    description: "기존 명함 개선 및 리뉴얼 작업 요청",
    detailDescription: "명함 리뉴얼 서비스는 기존 명함 디자인을 개선하고 새로운 브랜드 아이덴티티를 반영한 명함으로 업데이트해드립니다.",
    whenNeeded: [
      "기존 명함 디자인이 구식일 때",
      "새로운 브랜드 아이덴티티를 반영하고 싶을 때",
      "명함 디자인 개선이 필요한 경우",
      "전문적인 리뉴얼 작업이 필요한 경우",
    ],
  },
  {
    id: "design-brand-logo",
    title: "브랜드 로고",
    description: "브랜드 아이덴티티를 위한 로고 디자인 요청",
    detailDescription: "브랜드 로고 서비스는 브랜드의 전체적인 아이덴티티를 구축하기 위한 핵심 로고를 디자인해드립니다. 브랜드의 가치와 비전을 시각적으로 표현합니다.",
    whenNeeded: [
      "브랜드 아이덴티티 구축이 필요할 때",
      "통합된 브랜드 이미지가 필요할 때",
      "전문적인 브랜드 로고가 필요한 경우",
      "브랜딩 리소스가 부족한 경우",
    ],
  },
  // 경력 영업사원이 많이 찾아요
  {
    id: "design-online-card",
    title: "온라인 명함 제작",
    description: "디지털 명함 제작 및 온라인 명함 디자인 요청",
    detailDescription: "온라인 명함 제작 서비스는 디지털 환경에 최적화된 온라인 명함을 제작해드립니다. QR 코드, 링크 공유 등 디지털 기능을 활용한 현대적인 명함을 제공합니다.",
    whenNeeded: [
      "디지털 명함이 필요할 때",
      "온라인에서 명함을 공유하고 싶을 때",
      "QR 코드가 포함된 명함이 필요할 때",
      "전문적인 온라인 명함 제작이 필요한 경우",
    ],
  },
  {
    id: "design-logo-variation",
    title: "로고 변형 디자인",
    description: "로고의 다양한 변형 및 응용 디자인 요청",
    detailDescription: "로고 변형 디자인 서비스는 기본 로고를 다양한 상황과 매체에 맞게 변형하고 응용한 디자인을 제공합니다. 수평형, 수직형, 아이콘형 등 다양한 버전을 제작합니다.",
    whenNeeded: [
      "다양한 매체에 로고를 적용해야 할 때",
      "로고의 다양한 변형이 필요할 때",
      "특정 공간에 맞는 로고가 필요할 때",
      "전문적인 로고 변형 디자인이 필요한 경우",
    ],
  },
  {
    id: "design-card-set",
    title: "명함 세트 디자인",
    description: "팀 단위 명함 세트 디자인 작업 요청",
    detailDescription: "명함 세트 디자인 서비스는 팀이나 부서 전체를 위한 통일된 디자인의 명함 세트를 제작해드립니다. 일관된 브랜드 이미지를 유지하면서 개별 정보를 반영합니다.",
    whenNeeded: [
      "팀 전체의 명함이 필요할 때",
      "부서 단위로 명함을 제작해야 할 때",
      "통일된 디자인의 명함 세트가 필요할 때",
      "전문적인 명함 세트 디자인이 필요한 경우",
    ],
  },
  {
    id: "design-logo-card",
    title: "로고+명함 패키지",
    description: "로고와 명함을 함께 디자인하는 패키지 요청",
    detailDescription: "로고+명함 패키지 서비스는 브랜드 로고와 명함을 함께 디자인하여 일관된 브랜드 아이덴티티를 구축해드립니다. 통합된 디자인으로 브랜드 인지도를 높입니다.",
    whenNeeded: [
      "로고와 명함을 동시에 제작해야 할 때",
      "일관된 브랜드 아이덴티티가 필요할 때",
      "패키지 디자인이 필요한 경우",
      "전문적인 통합 디자인이 필요한 경우",
    ],
  },
  // 관리자가 많이 찾아요
  {
    id: "design-corporate-logo",
    title: "법인 로고 디자인",
    description: "법인 브랜드 로고 디자인 작업 요청",
    detailDescription: "법인 로고 디자인 서비스는 법인의 공식 브랜드 로고를 전문적으로 디자인해드립니다. 법인의 신뢰성과 전문성을 시각적으로 표현하는 고품질의 로고를 제작합니다.",
    whenNeeded: [
      "법인 설립 시 공식 로고가 필요할 때",
      "법인 브랜드 아이덴티티 구축이 필요할 때",
      "전문적인 법인 로고가 필요한 경우",
      "법인 브랜딩 리소스가 부족한 경우",
    ],
  },
  {
    id: "design-executive-card",
    title: "임원 명함 디자인",
    description: "임원진용 프리미엄 명함 디자인 요청",
    detailDescription: "임원 명함 디자인 서비스는 임원진을 위한 프리미엄 명함을 디자인해드립니다. 고급스럽고 전문적인 디자인으로 임원진의 위상을 표현합니다.",
    whenNeeded: [
      "임원진용 명함이 필요할 때",
      "프리미엄 명함 디자인이 필요할 때",
      "고급스러운 명함이 필요한 경우",
      "전문적인 임원 명함 디자인이 필요한 경우",
    ],
  },
  {
    id: "design-logo-guideline",
    title: "로고 가이드라인",
    description: "로고 사용 가이드라인 및 매뉴얼 제작 요청",
    detailDescription: "로고 가이드라인 서비스는 로고의 올바른 사용 방법을 정의한 가이드라인과 매뉴얼을 제작해드립니다. 브랜드 일관성을 유지하기 위한 표준을 제공합니다.",
    whenNeeded: [
      "로고 사용 표준이 필요할 때",
      "브랜드 일관성을 유지해야 할 때",
      "로고 사용 매뉴얼이 필요할 때",
      "전문적인 가이드라인 제작이 필요한 경우",
    ],
  },
  {
    id: "design-card-template",
    title: "명함 템플릿 제작",
    description: "표준 명함 템플릿 제작 및 관리 요청",
    detailDescription: "명함 템플릿 제작 서비스는 회사 표준에 맞는 명함 템플릿을 제작해드립니다. 일관된 디자인으로 효율적인 명함 제작을 지원합니다.",
    whenNeeded: [
      "표준 명함 템플릿이 필요할 때",
      "일관된 명함 디자인이 필요할 때",
      "명함 제작 효율화가 필요할 때",
      "전문적인 템플릿 제작이 필요한 경우",
    ],
  },
  // 실무지원 서비스
  {
    id: "practical-seo-blog",
    title: "준최적화블로그 구매",
    description: "네이버 블로그 SEO 최적화 및 운영 지원 서비스. 검색 노출 향상을 위한 블로그 구매 및 관리 지원",
    detailDescription: "준최적화블로그 구매 서비스는 네이버 블로그의 검색 노출을 향상시키기 위한 SEO 최적화된 블로그를 구매하고 운영할 수 있도록 지원해드립니다. 검색 엔진 최적화가 적용된 블로그로 더 많은 고객에게 도달할 수 있습니다.",
    whenNeeded: [
      "네이버 블로그 검색 노출을 높이고 싶을 때",
      "SEO 최적화된 블로그가 필요할 때",
      "온라인 마케팅 채널 확대가 필요할 때",
      "블로그 운영 및 관리 지원이 필요한 경우",
    ],
  },
  {
    id: "practical-recruitment-landing",
    title: "채용랜딩페이지",
    description: "채용을 위한 랜딩페이지 제작 작업 요청",
    detailDescription: "채용랜딩페이지 제작 서비스는 효과적인 인재 채용을 위한 전문적인 랜딩페이지를 디자인하고 제작해드립니다. 회사의 문화와 채용 정보를 효과적으로 전달하여 우수한 인재를 유치할 수 있는 랜딩페이지를 제공합니다.",
    recruitmentImageUrl: "/images/강남지점 채용공고.png",
    whenNeeded: [
      "신규 인재 채용을 위한 랜딩페이지가 필요할 때",
      "채용 공고를 효과적으로 홍보하고 싶을 때",
      "회사 문화와 채용 정보를 한눈에 보여주고 싶을 때",
      "전문적인 채용 랜딩페이지 제작이 필요한 경우",
    ],
  },
];

export default function ServiceDetailPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const params = useParams();
  const serviceId = params?.id as string;

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showLandingPageModal, setShowLandingPageModal] = useState(false);
  const [showRecruitmentImageModal, setShowRecruitmentImageModal] = useState(false);
  const [selectedLandingPageIndex, setSelectedLandingPageIndex] = useState(0);
  const [applicationForm, setApplicationForm] = useState({
    name: "",
    email: "",
    phone: "",
    department: "",
    requestDetail: "",
    deadline: "",
  });
  const [newRequest, setNewRequest] = useState({
    title: "",
    description: "",
    deadline: "",
    recipient_id: "",
    department: "",
  });
  const [users, setUsers] = useState<
    Array<{ id: string; name: string; email: string; branch: string; is_admin?: boolean; is_super_admin?: boolean }>
  >([]);
  const [creating, setCreating] = useState(false);
  const [recipientSearch, setRecipientSearch] = useState('');
  const [showRecipientDropdown, setShowRecipientDropdown] = useState(false);
  const [filteredUsers, setFilteredUsers] = useState<
    Array<{ id: string; name: string; email: string; branch: string; is_admin?: boolean; is_super_admin?: boolean }>
  >([]);
  const [branches, setBranches] = useState<string[]>([]);
  const [filteredBranches, setFilteredBranches] = useState<string[]>([]);
  const [showBranchDropdown, setShowBranchDropdown] = useState(false);
  const [branchSearch, setBranchSearch] = useState("");
  const [selectedBranch, setSelectedBranch] = useState<string | null>(null);
  const [showFloatingButton, setShowFloatingButton] = useState(false);

  const selectedService = services.find((s) => s.id === serviceId);

  // 스크롤 감지하여 floating 버튼 표시/숨김
  useEffect(() => {
    const handleScroll = () => {
      const scrollY = window.scrollY || window.pageYOffset;
      // 300px 이상 스크롤하면 버튼 표시
      setShowFloatingButton(scrollY > 300);
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (user) {
      loadUsers();
      // 사용자 정보로 양식 자동 채우기
      setApplicationForm({
        name: user.name || "",
        email: user.email || "",
        phone: user.emergency_contact || "",
        department: user.branch || "",
        requestDetail: "",
        deadline: "",
      });
    }
  }, [user]);

  const loadUsers = async () => {
    if (!user) return;
    try {
      const usersResult = await getUsers();
      if (usersResult.success) {
        setUsers(usersResult.data || []);
        const uniqueBranches = Array.from(
          new Set(usersResult.data?.map(user => user.branch).filter(Boolean))
        ).filter(branch => branch !== '대표이사').sort();
        setBranches(uniqueBranches);
        setFilteredBranches(uniqueBranches);
      }
    } catch (error) {
      logger.error("사용자 목록 로드 오류:", error);
    }
  };

  useEffect(() => {
    if (selectedBranch) {
      let baseUsers = users.filter((candidate) => {
        return candidate.id !== user?.id;
      });
      if (selectedBranch) {
        baseUsers = baseUsers.filter(u => u.branch === selectedBranch);
      }
      if (recipientSearch.trim()) {
        const filtered = baseUsers.filter(u => 
          u.name.toLowerCase().includes(recipientSearch.toLowerCase()) ||
          u.email.toLowerCase().includes(recipientSearch.toLowerCase())
        );
        setFilteredUsers(filtered);
      } else {
        setFilteredUsers(baseUsers);
      }
    } else {
      setFilteredUsers(users.filter(u => u.id !== user?.id));
    }
  }, [recipientSearch, users, user, selectedBranch]);

  const handleRecipientSelect = (selectedUser: { id: string; name: string; email: string }) => {
    setNewRequest({...newRequest, recipient_id: selectedUser.id});
    setRecipientSearch(selectedUser.name);
    setShowRecipientDropdown(false);
  };

  const handleRecipientSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setRecipientSearch(value);
    setShowRecipientDropdown(true);
    if (!value.trim()) {
      setNewRequest({...newRequest, recipient_id: ''});
    }
  };

  const handleCreateRequest = async () => {
    if (
      !user ||
      !newRequest.title ||
      !newRequest.description ||
      !newRequest.recipient_id ||
      !newRequest.deadline
    ) {
      alert("모든 필드를 입력해주세요.");
      return;
    }

    try {
      setCreating(true);
      const result = await createWorkCooperationRequest({
        requester_id: user.id,
        recipient_id: newRequest.recipient_id!,
        title: newRequest.title!,
        description: newRequest.description!,
        deadline: newRequest.deadline!,
        status: "pending",
        department: newRequest.department,
      });

      if (result.success) {
        alert("업무협조요청이 생성되었습니다.");
        router.push("/work-cooperation");
      } else {
        alert(result.error || "요청 생성 중 오류가 발생했습니다.");
      }
    } catch (error) {
      logger.error("요청 생성 오류:", error);
      alert("요청 생성 중 오류가 발생했습니다.");
    } finally {
      setCreating(false);
    }
  };

  useEffect(() => {
    if (!isLoading && !user) {
      router.push("/auth/login");
    }
  }, [user, isLoading, router]);

  if (isLoading) {
    return (
      <div className={styles.container}>
        <div className={styles.loadingContainer}>
          <div className={styles.spinner}></div>
          <p className={styles.loadingText}>로딩 중...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  if (!selectedService) {
    return (
      <ThemeWrapper>
        <div className={styles.container}>
          <Header />
          <div className={styles.contentWrapper}>
            <div className={styles.emptyState}>
              <h3 className={styles.emptyTitle}>서비스를 찾을 수 없습니다</h3>
              <p className={styles.emptyDescription}>
                요청하신 서비스가 존재하지 않습니다.
              </p>
              <button
                onClick={() => router.push("/work-cooperation")}
                className={styles.emptyActionButton}
              >
                서비스 카탈로그로 돌아가기
              </button>
            </div>
          </div>
        </div>
      </ThemeWrapper>
    );
  }

  const handleApply = () => {
    setNewRequest({
      title: `${selectedService.title} 요청`,
      description: `${selectedService.description}\n\n상세 요청 사항을 입력해주세요.`,
      deadline: "",
      recipient_id: "",
      department: "",
    });
    setShowCreateModal(true);
  };

  return (
    <ThemeWrapper>
      <div className={styles.container}>
        <Header />

        <div className={styles.contentWrapper}>
          <div className={`${styles.serviceDetailPage} ${serviceId === "practical-business-card-online" ? styles.businessCardOnlinePage : ""}`}>
            <div className={styles.serviceDetailContent}>
              <div className={styles.serviceDetailLeft}>
                {serviceId === "design-landing-page" || serviceId === "practical-landing-page" || serviceId === "design-pr-landing-page" || serviceId === "practical-recruitment-landing" ? (
                  <>
                    {/* 랜딩페이지 전용 레이아웃 */}
                    <div className={styles.landingPagePreview}>
                      <div className={styles.landingPageImageWrapper}>
                        <img
                          src={
                            serviceId === "design-pr-landing-page"
                              ? "/images/pr_page.png"
                              : serviceId === "practical-recruitment-landing"
                              ? "/images/recruit.png"
                              : "/images/landingsample.png"
                          }
                          alt={selectedService.title}
                          className={styles.landingPageImage}
                        />
                        {/* 실제 페이지 보기 버튼 */}
                        {serviceId === "practical-recruitment-landing" && selectedService.recruitmentImageUrl ? (
                          <div className={styles.landingPageActions}>
                            <button
                              className={styles.viewPageButton}
                              onClick={() => {
                                setShowRecruitmentImageModal(true);
                              }}
                              title="실제 이미지 보기"
                            >
                              <Eye size={18} />
                              실제 이미지 보기
                            </button>
                          </div>
                        ) : selectedService.landingPageUrls && selectedService.landingPageUrls.length > 0 ? (
                          <div className={styles.landingPageActions}>
                            <button
                              className={styles.viewPageButton}
                              onClick={() => {
                                setSelectedLandingPageIndex(0);
                                setShowLandingPageModal(true);
                              }}
                              title="실제 페이지 보기"
                            >
                              <Eye size={18} />
                              실제 페이지 보기
                            </button>
                          </div>
                        ) : null}
                      </div>
         
                    </div>
                  </>
                ) : (
                  <>
                    {/* 명함 등 다른 서비스 레이아웃 */}
                    <div className={styles.imageAndCardRow}>
                      <div className={styles.serviceDetailImageWrapper}>
                        <img
                          src={
                            serviceId === "practical-seo-blog"
                              ? "/images/naverblog.png"
                              : serviceId === "practical-recruitment-landing"
                              ? "/images/recruit.png"
                              : "/images/edu.png"
                          }
                          alt={selectedService.title}
                          className={styles.serviceDetailImage}
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>
              
              {/* 오른쪽 서비스 정보 카드 - 모든 서비스에 공통 */}
              <div className={styles.serviceDetailRight}>
                <div className={styles.serviceDetailCard}>
                  {/* 서비스 안내 */}
                  <div className={styles.serviceInfoSection}>
                    <h3 className={styles.serviceInfoTitle}>
                      {selectedService.title}
                    </h3>
                    <p className={styles.serviceInfoDescription}>
                      영업단을 위한 무료 서비스입니다. 업무협조 요청을 통해 디자이너의 도움을 받으세요.
                    </p>  
                  </div>

                  {/* 서비스 정보 */}
                  <div className={styles.serviceSpecs}>
                    <div className={styles.specItem}>
                      <span className={styles.specLabel}>작업일</span>
                      <span className={styles.specValue}>1일</span>
                    </div>
                    <div className={styles.specItem}>
                      <span className={styles.specLabel}>수정 횟수</span>
                      <span className={styles.specValue}>3회</span>
                    </div>
                    <div className={styles.specItem}>
                      <span className={styles.specLabel}>시안개수</span>
                      <span className={styles.specValue}>1개</span>
                    </div>
                    <div className={styles.specItem}>
                      <span className={styles.specLabel}>보정작업</span>
                      <span className={styles.specCheck}>✓</span>
                    </div>
                    <div className={styles.specItem}>
                      <span className={styles.specLabel}>상업적 이용 가능</span>
                      <span className={styles.specCheck}>✓</span>
                    </div>
                  </div>
                  
                  {/* 버튼 */}
                  <div className={styles.actionButtons}>
                    <button
                      onClick={handleApply}
                      className={styles.purchaseButton}
                    >
                      신청하기
                    </button>
                  </div>
                </div>
              </div>
            </div>
            
            {serviceId !== "practical-seo-blog" && 
             serviceId !== "practical-recruitment-landing" && 
             serviceId !== "design-landing-page" && 
             serviceId !== "practical-landing-page" && 
             serviceId !== "design-pr-landing-page" && (
              <div className={styles.serviceDetailDescriptionSection}>
                ※ 위사진은 작업 예시입니다.
              </div>
            )}
            {serviceId !== "practical-business-card-online" && (
              <div className={`${styles.serviceDetailTitleSection} ${
                serviceId === "practical-seo-blog" || 
                serviceId === "practical-recruitment-landing" ||
                serviceId === "design-landing-page" ||
                serviceId === "practical-landing-page" ||
                serviceId === "design-pr-landing-page"
                  ? styles.serviceDetailTitleSectionNoNotice
                  : ""
              }`}>
                <h2 className={styles.serviceDetailTitle}>
                  {selectedService.title}
                </h2>
              </div>
            )}

            {/* 1. 이 서비스는 언제 필요한가요? 섹션 */}
            <div className={styles.serviceDetailInfoSection}>
              <div className={styles.serviceDetailInfo}>
                {/* <h3 className={styles.serviceDetailInfoTitle}>
                  이 서비스는 언제 필요한가요?
                </h3> */}
                {/* 고민 이미지 */}
                <div className={styles.whenNeededImageContainer}>
                  <img 
                    src="/images/work-cop/whyservice.png" 
                    alt="이런 고민을 가지고 있나요?"
                    className={styles.whenNeededImage}
                  />
                </div>
                {/* <ul className={styles.serviceDetailList}>
                  {selectedService.whenNeeded.map((item, index) => (
                    <li key={index}>{item}</li>
                  ))}
                </ul> */}
              </div>
            </div>

            {/* 2. 기대효과 섹션 */}
            {selectedService.expectedEffects && selectedService.expectedEffects.length > 0 && (
              <div className={styles.expectedEffectsSection}>
                <h2 className={styles.expectedEffectsTitle}>기대효과</h2>
                <div className={styles.expectedEffectsGrid}>
                  {selectedService.expectedEffects.map((effect, index) => (
                    <div key={index} className={styles.expectedEffectCard}>
                      <div className={styles.expectedEffectIcon}>
                        {effect.image && (
                          <img 
                            src={effect.image} 
                            alt={effect.title}
                            className={styles.expectedEffectImage}
                          />
                        )}
                        {(effect as any).icon && !effect.image && (
                          <span style={{ fontSize: '3rem' }}>{(effect as any).icon}</span>
                        )}
                      </div>
                      <h3 className={styles.expectedEffectTitle}>{effect.title}</h3>
                      <p className={styles.expectedEffectDescription}>{effect.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 3. 특징 섹션 */}
            {selectedService.features && selectedService.features.length > 0 && (
              <div className={styles.featuresSection}>
                <div className={styles.featuresContent}>
                  <div className={styles.featuresCards}>
                    {selectedService.features.map((feature, index) => (
                      <div key={index} className={styles.featureCard}>
                        <div className={styles.featureIcon}>
                          {feature.image && (
                            <img 
                              src={feature.image} 
                              alt={feature.title}
                              className={styles.featureImage}
                            />
                          )}
                          {(feature as any).icon && !feature.image && (
                            <span style={{ fontSize: '2rem' }}>{(feature as any).icon}</span>
                          )}
                        </div>
                        <div className={styles.featureContent}>
                          <h3 className={styles.featureTitle}>{feature.title}</h3>
                          <p className={styles.featureSubtitle}>{feature.subtitle}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                  {selectedService.featuresMainText && (
                    <div className={styles.featuresMainText}>
                      {selectedService.featuresMainText}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 4. 상세 내용 섹션 */}
            {selectedService.detailedContents && (
              <div className={styles.serviceDetailInfoSection}>
                <div className={styles.serviceDetailInfo}>
                  <h3 className={styles.serviceDetailInfoTitle}>상세 내용</h3>
                  {selectedService.detailedContents.description && (
                    <p 
                      className={styles.serviceDetailDescription}
                      dangerouslySetInnerHTML={{ __html: selectedService.detailedContents.description }}
                    />
                  )}
                  {selectedService.detailedContents.conditions && selectedService.detailedContents.conditions.length > 0 && (
                    <ul className={styles.serviceDetailList}>
                      {selectedService.detailedContents.conditions.map((condition, index) => (
                        <li key={index}>{condition}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {/* 5. 제공 파일 형식 섹션 - practical-business-card-online 전용 */}
            {serviceId === "practical-business-card-online" && (selectedService as any).fileFormats && (
              <div className={styles.fileFormatsSection}>
                <h2 className={styles.fileFormatsTitle}>제공 파일 형식</h2>
                <div className={styles.fileFormatsGrid}>
                  {(selectedService as any).fileFormats.map((format: any, index: number) => (
                    <div key={index} className={styles.fileFormatCard}>
                      <div className={styles.fileFormatHeader}>
                        <span className={styles.fileFormatType}>{format.format}</span>
                        <span className={styles.fileFormatResolution}>{format.resolution}</span>
                      </div>
                      <p className={styles.fileFormatDescription}>{format.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 6. 필수 입력 섹션 */}
            {selectedService.requiredInputs && selectedService.requiredInputs.length > 0 && (
              <div className={styles.requiredInputsSection}>
                <h3 className={styles.requiredInputsTitle}>필수 입력</h3>
                <div className={styles.requiredInputsGrid}>
                  {selectedService.requiredInputs.map((input, index) => (
                    <button key={index} className={styles.requiredInputButton}>
                      {input.icon && (
                        <img 
                          src={input.icon} 
                          alt={input.label}
                          className={styles.requiredInputIcon}
                        />
                      )}
                      <span className={styles.requiredInputLabel}>{input.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 7. FAQ 섹션 - practical-business-card-online 전용 */}
            {serviceId === "practical-business-card-online" && (selectedService as any).faq && (
              <div className={styles.faqSection}>
                <h2 className={styles.faqTitle}>자주 묻는 질문</h2>
                <div className={styles.faqList}>
                  {(selectedService as any).faq.map((item: any, index: number) => (
                    <div key={index} className={styles.faqItem}>
                      <h3 className={styles.faqQuestion}>{item.question}</h3>
                      <p className={styles.faqAnswer}>{item.answer}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>
        </div>

        {/* Floating 신청하기 버튼 - 스크롤 시 따라다님 */}
        {showFloatingButton && (
          <div className={styles.floatingApplyButton}>
            <button
              onClick={handleApply}
              className={styles.floatingPurchaseButton}
            >
              신청하기
            </button>
          </div>
        )}

        {/* 새 요청 생성 모달 */}
        {showCreateModal && (
          <div className={styles.modalOverlay} onClick={() => setShowCreateModal(false)}>
            <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
              <div className={styles.modalHeader}>
                <div className={styles.modalTitleSection}>
                  <h3 className={styles.modalTitle}>새 요청 작성</h3>
                  <p className={styles.modalSubtitle}>업무협조가 필요한 내용을 작성해주세요</p>
                </div>
                <button 
                  className={styles.modalCloseButton}
                  onClick={() => setShowCreateModal(false)}
                >
                  <X size={20} />
                </button>
              </div>

              <div className={styles.modalForm}>
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>
                    요청 제목 <span className={styles.required}>*</span>
                  </label>
                  <input
                    type="text"
                    value={newRequest.title || ""}
                    onChange={(e) =>
                      setNewRequest({ ...newRequest, title: e.target.value })
                    }
                    placeholder="예: 마케팅 자료 검토 요청"
                    className={styles.formInput}
                  />
                </div>

                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>
                      요청 부서 <span className={styles.required}>*</span>
                    </label>
                    <div className={styles.recipientSearchContainer} data-dropdown>
                      <input
                        type="text"
                        value={branchSearch}
                        onChange={(e) => {
                          setBranchSearch(e.target.value);
                          setFilteredBranches(
                            branches.filter((branch) =>
                              branch.toLowerCase().includes(e.target.value.toLowerCase())
                            )
                          );
                        }}
                        onFocus={() => setShowBranchDropdown(true)}
                        placeholder="부서 이름으로 검색..."
                        className={styles.recipientSearchInput}
                      />
                      {showBranchDropdown && (
                        <div className={styles.recipientDropdown}>
                          {filteredBranches.length > 0 ? (
                            filteredBranches.map((branch, index) => (
                              <div
                                key={index}
                                className={styles.recipientOption}
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  setSelectedBranch(branch);
                                  setNewRequest({
                                    ...newRequest,
                                    department: branch,
                                  });
                                  setBranchSearch(branch);
                                  setShowBranchDropdown(false);
                                }}
                              >
                                <div className={styles.recipientName}>{branch}</div>
                              </div>
                            ))
                          ) : (
                            <div className={styles.noResults}>검색 결과가 없습니다</div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>
                      마감일 <span className={styles.required}>*</span>
                    </label>
                    <input
                      type="date"
                      value={newRequest.deadline || ""}
                      onChange={(e) =>
                        setNewRequest({
                          ...newRequest,
                          deadline: e.target.value,
                        })
                      }
                      className={styles.formInput}
                      min={new Date().toISOString().split('T')[0]}
                    />
                  </div>

                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>
                      담당자 <span className={styles.required}>*</span>
                    </label>
                    <div className={styles.recipientSearchContainer} data-dropdown>
                      <input
                        type="text"
                        value={recipientSearch}
                        onChange={handleRecipientSearch}
                        onFocus={() => setShowRecipientDropdown(true)}
                        placeholder="담당자 이름, 이메일로 검색..."
                        className={styles.recipientSearchInput}
                      />
                      {showRecipientDropdown && (
                        <div className={styles.recipientDropdown}>
                          {filteredUsers.length > 0 ? (
                            filteredUsers.map((user) => (
                              <div
                                key={user.id}
                                className={styles.recipientOption}
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  handleRecipientSelect(user);
                                }}
                              >
                                <div className={styles.recipientName}>{user.name}</div>
                                <div className={styles.recipientInfo}>
                                  {user.email}
                                </div>
                              </div>
                            ))
                          ) : (
                            <div className={styles.noResults}>검색 결과가 없습니다</div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>상세 내용</label>
                  <textarea
                    value={newRequest.description || ""}
                    onChange={(e) =>
                      setNewRequest({
                        ...newRequest,
                        description: e.target.value,
                      })
                    }
                    rows={3}
                    className={styles.formTextarea}
                    placeholder="요청 내용을 자세히 작성해주세요"
                  />
                </div>
              </div>

              <div className={styles.modalActions}>
                <button
                  onClick={() => setShowCreateModal(false)}
                  className={styles.cancelButton}
                >
                  취소
                </button>
                <button
                  onClick={handleCreateRequest}
                  disabled={creating}
                  className={styles.submitButton}
                >
                  {creating ? "작성 중..." : "요청 제출"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 채용랜딩페이지 이미지 미리보기 모달 */}
        {showRecruitmentImageModal && selectedService?.recruitmentImageUrl && (
          <div className={styles.modalOverlay} onClick={() => setShowRecruitmentImageModal(false)}>
            <div className={styles.recruitmentImageModalContent} onClick={(e) => e.stopPropagation()}>
              <div className={styles.landingPageModalHeader}>
                <h3 className={styles.landingPageModalTitle}>채용공고 전체 보기</h3>
                <button
                  className={styles.modalCloseButton}
                  onClick={() => setShowRecruitmentImageModal(false)}
                >
                  <X size={20} />
                </button>
              </div>
              <div className={styles.recruitmentImageModalBody}>
                <img
                  src={selectedService.recruitmentImageUrl}
                  alt="채용공고 전체"
                  className={styles.recruitmentImageFull}
                />
              </div>
            </div>
          </div>
        )}

        {/* 랜딩페이지 미리보기 모달 */}
        {showLandingPageModal && selectedService?.landingPageUrls && selectedService.landingPageUrls.length > 0 && (
          <div className={styles.modalOverlay} onClick={() => setShowLandingPageModal(false)}>
            <div className={styles.landingPageModalContent} onClick={(e) => e.stopPropagation()}>
              <div className={styles.landingPageModalHeader}>
                <h3 className={styles.landingPageModalTitle}>실제 랜딩페이지 미리보기</h3>
                <button
                  className={styles.modalCloseButton}
                  onClick={() => setShowLandingPageModal(false)}
                >
                  <X size={20} />
                </button>
              </div>
              {/* 랜딩페이지 탭 */}
              {selectedService.landingPageUrls.length > 1 && (
                <div className={styles.landingPageTabs}>
                  {selectedService.landingPageUrls.map((url, index) => (
                    <button
                      key={index}
                      className={`${styles.landingPageTab} ${
                        selectedLandingPageIndex === index ? styles.landingPageTabActive : ""
                      }`}
                      onClick={() => setSelectedLandingPageIndex(index)}
                    >
                      랜딩페이지 {index + 1}
                    </button>
                  ))}
                </div>
              )}
              <div className={styles.landingPageModalBody}>
                <iframe
                  key={selectedLandingPageIndex}
                  src={selectedService.landingPageUrls[selectedLandingPageIndex]}
                  className={styles.landingPageIframe}
                  title="랜딩페이지 미리보기"
                  allow="fullscreen"
                />
                <div className={styles.landingPageModalFooter}>
                  <a
                    href={selectedService.landingPageUrls[selectedLandingPageIndex]}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.openInNewTabLink}
                  >
                    <ExternalLink size={16} />
                    새 탭에서 열기
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </ThemeWrapper>
  );
}

