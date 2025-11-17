"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useState, useRef, useLayoutEffect } from "react";
import Header from "@/components/Navigation";
import {
  getWorkCooperationRequests,
  createWorkCooperationRequest,
  respondToWorkCooperationRequest,
  updateWorkCooperationRequestStatus,
  updateWorkCooperationRequest,
  getUsers,
  type WorkCooperationRequest,
  type CreateWorkCooperationRequest,
} from "@/lib/workCooperation";
import {
  Plus,
  Clock,
  CheckCircle,
  XCircle,
  Pause,
  Calendar,
  User,
  MessageSquare,
  Filter,
  Search,
  Eye,
  AlertTriangle,
  Timer,
  FileText,
  Building2,
  Send,
  X,
} from "lucide-react";
import styles from "./page.module.css";
import { ThemeWrapper } from "@/components/ThemeWrapper";
import { useMaintenanceCheck } from "@/utils/maintenanceCheck";

// 서비스 카탈로그 데이터 (컴포넌트 외부로 이동하여 Hooks 순서 문제 해결)
const mainSections = [
  {
    id: "section1",
    title: "신입 영업사원이<br/>많이 찾아요",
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
    title: "경력 영업사원이<br/>많이 찾아요",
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
    title: "관리자가<br/>많이 찾아요",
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

export default function WorkCooperationPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const { MaintenanceGuard } = useMaintenanceCheck();
  const MANAGEMENT_SUPPORT_BRANCH = "경영지원본부";
  const MANAGEMENT_SUPPORT_MANAGER_ID = "5cefa989-634d-4cc3-b61b-e5848baf25e8";
  const MANAGEMENT_SUPPORT_MANAGER_NAME = "유현모";

  const [requests, setRequests] = useState<WorkCooperationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showResponseModal, setShowResponseModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedRequest, setSelectedRequest] =
    useState<WorkCooperationRequest | null>(null);
  // 필터 상태 - 초기값: "all" (전체)
  const [filter, setFilter] = useState<"all" | "sent" | "received">("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState("");

  // 페이지네이션 상태
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;

  // 새 요청 생성 상태
  const [newRequest, setNewRequest] = useState<
    Partial<CreateWorkCooperationRequest>
  >({
    title: "",
    description: "",
    deadline: "",
    recipient_id: "",
  });
  const [users, setUsers] = useState<
    Array<{ id: string; name: string; email: string; branch: string; is_admin?: boolean; is_super_admin?: boolean }>
  >([]);
  const [creating, setCreating] = useState(false);
  
  // 담당자 검색 관련 상태
  const [recipientSearch, setRecipientSearch] = useState('');
  const [showRecipientDropdown, setShowRecipientDropdown] = useState(false);
  const [filteredUsers, setFilteredUsers] = useState<
    Array<{ id: string; name: string; email: string; branch: string; is_admin?: boolean; is_super_admin?: boolean }>
  >([]);

  // 지점 검색 관련 상태
  const [branches, setBranches] = useState<string[]>([]);
  const [filteredBranches, setFilteredBranches] = useState<string[]>([]);
  const [showBranchDropdown, setShowBranchDropdown] = useState(false);
  const [branchSearch, setBranchSearch] = useState("");
  const [selectedBranch, setSelectedBranch] = useState<string | null>(null);

  // 서비스 카탈로그 상태
  const [selectedMainSection, setSelectedMainSection] = useState<string>("section1");
  
  // 메인 탭 상태 (요청 관리 / 서비스 카탈로그) - 초기값: "requests" (요청 관리)
  const [activeMainTab, setActiveMainTab] = useState<"requests" | "catalog">("requests");
  
  // 탭 슬라이더 위치를 위한 ref
  const mainTabsRef = useRef<HTMLDivElement>(null);
  const tabButtonRefs = useRef<{ [key: string]: HTMLButtonElement | null }>({});
  
  // 필터 탭 슬라이더 위치를 위한 ref
  const filterTabsRef = useRef<HTMLDivElement>(null);
  const filterTabButtonRefs = useRef<{ [key: string]: HTMLButtonElement | null }>({});
  
  // 메인 탭 슬라이더 위치 업데이트 함수
  const updateMainSliderPosition = () => {
    if (mainTabsRef.current && tabButtonRefs.current[activeMainTab]) {
      const activeButton = tabButtonRefs.current[activeMainTab];
      const tabsContainer = mainTabsRef.current;
      
      if (activeButton && tabsContainer) {
        const containerRect = tabsContainer.getBoundingClientRect();
        const buttonRect = activeButton.getBoundingClientRect();
        
        if (buttonRect.width > 0) {
          const translateX = buttonRect.left - containerRect.left - 4; // padding 0.25rem (4px) 고려
          
          tabsContainer.style.setProperty("--slider-transform", `${translateX}px`);
          tabsContainer.style.setProperty("--slider-width", `${buttonRect.width}px`);
          return true;
        }
      }
    }
    return false;
  };

  // 메인 탭 변경 시 슬라이더 위치 업데이트 (useLayoutEffect로 초기 렌더링 시 즉시 실행)
  useLayoutEffect(() => {
    updateMainSliderPosition();
  }, [activeMainTab]);

  // 메인 탭 슬라이더 위치 업데이트 (추가 안전장치)
  useEffect(() => {
    const updateSliderPosition = () => {
      updateMainSliderPosition();
    };
    
    // DOM이 완전히 렌더링된 후 위치 업데이트 (여러 번 시도)
    const timeoutId1 = setTimeout(updateSliderPosition, 0);
    const timeoutId2 = setTimeout(updateSliderPosition, 50);
    const timeoutId3 = setTimeout(updateSliderPosition, 100);
    const timeoutId4 = setTimeout(updateSliderPosition, 200);
    
    // 페이지 로드 후에도 한 번 더 업데이트
    if (document.readyState === 'complete') {
      updateSliderPosition();
    } else {
      window.addEventListener('load', updateSliderPosition);
    }
    
    // 리사이즈 시 위치 업데이트
    window.addEventListener("resize", updateSliderPosition);
    
    return () => {
      clearTimeout(timeoutId1);
      clearTimeout(timeoutId2);
      clearTimeout(timeoutId3);
      clearTimeout(timeoutId4);
      window.removeEventListener("resize", updateSliderPosition);
      window.removeEventListener('load', updateSliderPosition);
    };
  }, [activeMainTab]);
  
  // 필터 탭 슬라이더 위치 업데이트 함수
  const updateFilterSliderPosition = () => {
    if (filterTabsRef.current && filterTabButtonRefs.current[filter]) {
      const activeButton = filterTabButtonRefs.current[filter];
      const tabsContainer = filterTabsRef.current;
      
      if (activeButton && tabsContainer) {
        const containerRect = tabsContainer.getBoundingClientRect();
        const buttonRect = activeButton.getBoundingClientRect();
        
        if (buttonRect.width > 0) {
          const translateX = buttonRect.left - containerRect.left;
          
          tabsContainer.style.setProperty("--filter-slider-transform", `${translateX}px`);
          tabsContainer.style.setProperty("--filter-slider-width", `${buttonRect.width}px`);
          return true;
        }
      }
    }
    return false;
  };

  // 필터 탭 변경 시 슬라이더 위치 업데이트 (useLayoutEffect로 초기 렌더링 시 즉시 실행)
  useLayoutEffect(() => {
    // 요청 관리 탭이 활성화되어 있을 때만 필터 탭 슬라이더 위치 업데이트
    if (activeMainTab === "requests") {
      updateFilterSliderPosition();
    }
  }, [filter, activeMainTab]);

  // 필터 탭 슬라이더 위치 업데이트 (추가 안전장치)
  useEffect(() => {
    // 요청 관리 탭이 활성화되어 있을 때만 필터 탭 슬라이더 위치 업데이트
    if (activeMainTab !== "requests") {
      return;
    }
    
    const updatePosition = () => {
      updateFilterSliderPosition();
    };
    
    // DOM이 완전히 렌더링된 후 위치 업데이트 (여러 번 시도)
    const timeoutId1 = setTimeout(updatePosition, 0);
    const timeoutId2 = setTimeout(updatePosition, 50);
    const timeoutId3 = setTimeout(updatePosition, 100);
    const timeoutId4 = setTimeout(updatePosition, 200);
    
    // 페이지 로드 후에도 한 번 더 업데이트
    if (document.readyState === 'complete') {
      updatePosition();
    } else {
      window.addEventListener('load', updatePosition);
    }
    
    // 리사이즈 시 위치 업데이트
    window.addEventListener("resize", updatePosition);
    
    return () => {
      clearTimeout(timeoutId1);
      clearTimeout(timeoutId2);
      clearTimeout(timeoutId3);
      clearTimeout(timeoutId4);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener('load', updatePosition);
    };
  }, [filter, activeMainTab]);

  // 응답 상태
  const [responseData, setResponseData] = useState({
    status: "approved" as "approved" | "rejected" | "on_hold",
    response_message: "",
  });
  const [responding, setResponding] = useState(false);

  // 수정 상태
  const [editData, setEditData] = useState({
    title: "",
    description: "",
    department: "",
    deadline: "",
    recipient_id: "",
  });
  const [editing, setEditing] = useState(false);
  
  // 수정용 담당자 검색 상태
  const [editRecipientSearch, setEditRecipientSearch] = useState("");
  const [showEditRecipientDropdown, setShowEditRecipientDropdown] = useState(false);
  
  // 수정용 부서 검색 상태
  const [editBranchSearch, setEditBranchSearch] = useState('');
  const [showEditBranchDropdown, setShowEditBranchDropdown] = useState(false);
  
  // 수정용 필터링된 결과 계산
  const isHyunmoUser = (candidate: { id: string; name: string; email: string }) => {
    if (!candidate) {
      return false;
    }

    const normalizedName = candidate.name?.trim() || "";
    const normalizedNameNoSpace = normalizedName.replace(/\s+/g, "");
    const normalizedEmail = (candidate.email?.trim() || "").toLowerCase();

    return (
      candidate.id === MANAGEMENT_SUPPORT_MANAGER_ID ||
      normalizedName.includes(MANAGEMENT_SUPPORT_MANAGER_NAME) ||
      normalizedNameNoSpace.includes("유현모") ||
      normalizedNameNoSpace.includes("현모") ||
      normalizedEmail.includes("hyunmo") ||
      normalizedEmail.includes("yhunmo") ||
      normalizedEmail.includes("yhmo")
    );
  };

  const editFilteredUsersBase = users.filter((candidate) => {
    const isHyunmo = isHyunmoUser(candidate);
    const isManagementSupport = editData.department === MANAGEMENT_SUPPORT_BRANCH;
    const isSameBranch = candidate.branch === editData.department;

    if (candidate.id === user?.id) {
      return false;
    }

    if (isManagementSupport) {
      if (!isSameBranch && !isHyunmo) {
        return false;
      }
    } else if (!isSameBranch) {
      return false;
    }

    if (candidate.is_super_admin && !isHyunmo) {
      return false;
    }

    if (candidate.is_admin && !isHyunmo) {
      return false;
    }

    return true;
  });

  const editFilteredUsers = editRecipientSearch.trim()
    ? editFilteredUsersBase.filter((candidate) =>
        candidate.name.toLowerCase().includes(editRecipientSearch.toLowerCase()) ||
        candidate.email.toLowerCase().includes(editRecipientSearch.toLowerCase())
      )
    : editFilteredUsersBase;
    
  const editFilteredBranches = editBranchSearch.trim()
    ? branches.filter(branch => 
        branch.toLowerCase().includes(editBranchSearch.toLowerCase())
      )
    : branches;

  useEffect(() => {
    if (isLoading) return;

    if (!user) {
      router.push("/auth/login");
      return;
    }

    loadData();
  }, [user, isLoading, router]);

  // 수정 모달이 열릴 때 검색 초기화
  useEffect(() => {
    if (showEditModal && selectedRequest) {
      setEditRecipientSearch(selectedRequest.recipient_name || "");
      setEditBranchSearch(selectedRequest.department || "");
      setShowEditRecipientDropdown(true);
      setShowEditBranchDropdown(true);
    }
  }, [showEditModal, selectedRequest]);

  // 수정 모달에서 부서가 변경될 때 담당자 검색 초기화
  useEffect(() => {
    if (showEditModal) {
      setEditRecipientSearch('');
      setEditData(prev => ({...prev, recipient_id: ''}));
    }
  }, [editData.department]);

  // 외부 클릭 시 드롭다운 닫기
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest('[data-dropdown]')) {
        setShowRecipientDropdown(false);
        setShowBranchDropdown(false);
        setShowEditRecipientDropdown(false);
        setShowEditBranchDropdown(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // 필터 변경 시 페이지를 1로 초기화
  useEffect(() => {
    setCurrentPage(1);
  }, [filter, statusFilter, searchTerm]);

  // 담당자 드롭다운 외부 클릭 시 닫기
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest('[data-dropdown]')) {
        setShowRecipientDropdown(false);
      }
    };

    if (showRecipientDropdown) {
      // mousedown 대신 click 이벤트 사용하고 약간의 지연 추가
      setTimeout(() => {
        document.addEventListener('click', handleClickOutside);
      }, 100);
      return () => document.removeEventListener('click', handleClickOutside);
    }
  }, [showRecipientDropdown]);

  // 담당자 검색 필터링 (관리자 제외, 경영지원본부는 예외)
  useEffect(() => {
    // 경영지원본부가 선택된 경우 모든 사용자 표시
    if (selectedBranch === MANAGEMENT_SUPPORT_BRANCH) {
      let baseUsers = users.filter((candidate) => {
        const isHyunmo = isHyunmoUser(candidate);
        return (
          candidate.id !== user?.id &&
          (candidate.branch === MANAGEMENT_SUPPORT_BRANCH || isHyunmo) &&
          (candidate.is_super_admin !== true || isHyunmo) &&
          (!candidate.is_admin || isHyunmo)
        );
      });

      const hyunmoCandidate = users.find(isHyunmoUser);
      if (
        hyunmoCandidate &&
        hyunmoCandidate.id !== user?.id &&
        !baseUsers.some((candidate) => candidate.id === hyunmoCandidate.id)
      ) {
        baseUsers = [...baseUsers, hyunmoCandidate];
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
      return;
    }
    
    // 다른 부서는 기존 로직 (관리자 제외)
    let baseUsers = users.filter((candidate) => {
      const isHyunmo = isHyunmoUser(candidate);
      return (
        candidate.id !== user?.id &&
        (candidate.is_admin !== true || isHyunmo) &&
        (candidate.is_super_admin !== true || isHyunmo)
      );
    });
    
    // 요청부서가 선택된 경우 해당 부서의 사용자만 필터링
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
  }, [recipientSearch, users, user, selectedBranch]);

  // 요청부서가 변경될 때 담당자 검색 초기화
  useEffect(() => {
    if (selectedBranch) {
      setRecipientSearch('');
      setNewRequest({...newRequest, recipient_id: ''});
    }
  }, [selectedBranch]);


  const loadData = async () => {
    if (!user) return;

    try {
      setLoading(true);
      const [requestsResult, usersResult] = await Promise.all([
        getWorkCooperationRequests(user.id),
        getUsers(),
      ]);

      if (requestsResult.success) {
        setRequests(requestsResult.data || []);
      }

      if (usersResult.success) {
        setUsers(usersResult.data || []);
        
        // users에서 고유한 branch 값들을 추출 (대표이사 제외)
        const uniqueBranches = Array.from(
          new Set(usersResult.data?.map(user => user.branch).filter(Boolean))
        ).filter(branch => branch !== '대표이사').sort();
        
        
        setBranches(uniqueBranches);
        setFilteredBranches(uniqueBranches);
      }
    } catch (error) {
      logger.error("데이터 로드 오류:", error);
    } finally {
      setLoading(false);
    }
  };

  // 담당자 선택 핸들러
  const handleRecipientSelect = (selectedUser: { id: string; name: string; email: string }) => {
    setNewRequest({...newRequest, recipient_id: selectedUser.id});
    setRecipientSearch(selectedUser.name);
    setShowRecipientDropdown(false);
  };

  // 담당자 검색 핸들러
  const handleRecipientSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setRecipientSearch(value);
    setShowRecipientDropdown(true);
    
    // 검색어가 비어있으면 선택된 담당자도 초기화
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
        setShowCreateModal(false);
        setNewRequest({
          title: "",
          description: "",
          deadline: "",
          recipient_id: "",
        });
        setRecipientSearch('');
        setShowRecipientDropdown(false);
        loadData();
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

  const handleViewDetail = (request: WorkCooperationRequest) => {
    setSelectedRequest(request);
    setShowDetailModal(true);
  };

  const handleEditRequest = (request: WorkCooperationRequest) => {
    setSelectedRequest(request);
    setEditData({
      title: request.title,
      description: request.description,
      department: request.department || "",
      deadline: request.deadline || request.deadline_end || "",
      recipient_id: request.recipient_id,
    });
    setEditRecipientSearch(request.recipient_name || "");
    setEditBranchSearch(request.department || "");
    setShowEditModal(true);
    setShowDetailModal(false);
  };

  const handleEditRecipientSelect = (selectedUser: { id: string; name: string; email: string }) => {
    setEditData({...editData, recipient_id: selectedUser.id});
    setEditRecipientSearch(selectedUser.name);
    setShowEditRecipientDropdown(false);
  };

  const handleEditRecipientSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setEditRecipientSearch(value);
    setShowEditRecipientDropdown(true);
    
    // 검색어가 비어있으면 선택된 담당자도 초기화
    if (!value.trim()) {
      setEditData({...editData, recipient_id: ''});
    }
  };

  const handleEditBranchSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setEditBranchSearch(value);
    setShowEditBranchDropdown(true);
  };

  const handleUpdateRequest = async () => {
    if (!selectedRequest || !editData.title.trim() || !editData.description.trim()) {
      alert("제목과 내용을 입력해주세요.");
      return;
    }

    if (!user) {
      alert("로그인이 필요합니다.");
      return;
    }

    try {
      setEditing(true);
      
      const result = await updateWorkCooperationRequest(
        selectedRequest.id,
        editData,
        user.id
      );

      if (result.success) {
        alert("요청이 수정되었습니다.");
        setShowEditModal(false);
        setShowDetailModal(false);
        
        // 데이터 새로고침
        loadData();
      } else {
        alert(result.error || "요청 수정 중 오류가 발생했습니다.");
      }
    } catch (error) {
      console.error("요청 수정 중 오류:", error);
      alert("요청 수정 중 오류가 발생했습니다.");
    } finally {
      setEditing(false);
    }
  };

  const handleRespond = async () => {
    if (!selectedRequest || !responseData.response_message.trim()) {
      alert("응답 메시지를 입력해주세요.");
      return;
    }

    try {
      setResponding(true);
      const result = await respondToWorkCooperationRequest(selectedRequest.id, {
        status: responseData.status,
        response_message: responseData.response_message,
      });

      if (result.success) {
        alert(selectedRequest.response_message ? "응답이 수정되었습니다." : "응답이 완료되었습니다.");
        setShowResponseModal(false);
        setSelectedRequest(null);
        setResponseData({ status: "approved", response_message: "" });
        loadData();
      } else {
        alert(result.error || "응답 처리 중 오류가 발생했습니다.");
      }
    } catch (error) {
      logger.error("응답 처리 오류:", error);
      alert("응답 처리 중 오류가 발생했습니다.");
    } finally {
      setResponding(false);
    }
  };

  const handleStatusUpdate = async (
    requestId: string,
    status: "completed" | "on_hold" | "extended"
  ) => {
    if (!confirm("상태를 변경하시겠습니까?")) return;

    try {
      const result = await updateWorkCooperationRequestStatus(requestId, {
        status,
      });
      if (result.success) {
        alert("상태가 업데이트되었습니다.");
        loadData();
      } else {
        alert(result.error || "상태 업데이트 중 오류가 발생했습니다.");
      }
    } catch (error) {
      logger.error("상태 업데이트 오류:", error);
      alert("상태 업데이트 중 오류가 발생했습니다.");
    }
  };

  // 날짜 포맷 함수
  const formatDate = (dateString: string | null | undefined) => {
    if (!dateString) return "날짜 없음";
    try {
      return new Date(dateString).toLocaleDateString("ko-KR", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch (error) {
      return "날짜 오류";
    }
  };

  // 데드라인 상태 계산
  const getDeadlineStatus = (deadlineEnd: string | null | undefined) => {
    if (!deadlineEnd) {
      return {
        status: "normal",
        days: 0,
        className: styles.deadlineNormal,
      };
    }
    
    const now = new Date();
    const deadline = new Date(deadlineEnd);
    
    // 유효하지 않은 날짜 체크
    if (isNaN(deadline.getTime())) {
      return {
        status: "normal",
        days: 0,
        className: styles.deadlineNormal,
      };
    }
    
    const diffTime = deadline.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      return {
        status: "overdue",
        days: Math.abs(diffDays),
        className: styles.deadlineOverdue,
      };
    } else if (diffDays === 0) {
      return {
        status: "today",
        days: 0,
        className: styles.deadlineToday,
      };
    } else if (diffDays <= 3) {
      return {
        status: "urgent",
        days: diffDays,
        className: styles.deadlineUrgent,
      };
    } else {
      return {
        status: "normal",
        days: diffDays,
        className: styles.deadlineNormal,
      };
    }
  };

  const filteredRequests = requests.filter((request) => {
    // 필터링
    if (filter === "sent" && request.requester_id !== user?.id) return false;
    if (filter === "received" && request.recipient_id !== user?.id)
      return false;
    if (statusFilter !== "all" && request.status !== statusFilter) return false;


    // 검색
    if (
      searchTerm &&
      !request.title.toLowerCase().includes(searchTerm.toLowerCase())
    )
      return false;

    return true;
  });

  // 페이지네이션 계산
  const totalPages = Math.ceil(filteredRequests.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentRequests = filteredRequests.slice(startIndex, endIndex);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const getStatusBadge = (status: string) => {
    const statusMap = {
      pending: { label: "대기중", className: styles.statusPending },
      approved: { label: "진행중", className: styles.statusApproved },
      rejected: { label: "거절됨", className: styles.statusRejected },
      on_hold: { label: "보류", className: styles.statusOnHold },
      completed: { label: "완료됨", className: styles.statusCompleted },
      extended: { label: "연장", className: styles.statusExtended },
    };

    const statusInfo = statusMap[status as keyof typeof statusMap] || {
      label: status,
      className: styles.statusOnHold,
    };

    return (
      <span className={`${styles.statusBadge} ${statusInfo.className}`}>
        {statusInfo.label}
      </span>
    );
  };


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



  return (
    <MaintenanceGuard>
    <ThemeWrapper>
      <div className={styles.container}>
        <Header />

        <div className={styles.contentWrapper}>
        {/* 메인 탭과 새 요청 작성 버튼 */}
        <div className={styles.headerTop}>
          {/* 메인 탭 (요청 관리 / 서비스 카탈로그) */}
          <div ref={mainTabsRef} className={styles.mainTabs}>
            <button
              ref={(el) => {
                tabButtonRefs.current["requests"] = el;
              }}
              onClick={() => setActiveMainTab("requests")}
              className={`${styles.mainTabButton} ${
                activeMainTab === "requests" ? styles.mainTabButtonActive : ""
              }`}
            >
              요청 관리
            </button>
            <button
              ref={(el) => {
                tabButtonRefs.current["catalog"] = el;
              }}
              onClick={() => setActiveMainTab("catalog")}
              className={`${styles.mainTabButton} ${
                activeMainTab === "catalog" ? styles.mainTabButtonActive : ""
              }`}
            >
              서비스 카탈로그
            </button>
          </div>
          
          <button
            onClick={() => setShowCreateModal(true)}
            className={styles.createButton}
          >
            <Plus size={18} />
            새 요청 작성
          </button>
        </div>

        {/* 요청 관리 탭 컨텐츠 */}
        {activeMainTab === "requests" && (
          <>
            {/* 필터 및 검색 */}
            <div className={styles.filterSection}>
              <div className={styles.filterRow}>
                <div ref={filterTabsRef} className={styles.filterTabs}>
                  <button
                    ref={(el) => {
                      filterTabButtonRefs.current["all"] = el;
                    }}
                    onClick={() => setFilter("all")}
                    className={`${styles.filterTab} ${
                      filter === "all" ? styles.filterTabActive : ""
                    }`}
                  >
                    전체
                  </button>
                  <button
                    ref={(el) => {
                      filterTabButtonRefs.current["sent"] = el;
                    }}
                    onClick={() => setFilter("sent")}
                    className={`${styles.filterTab} ${
                      filter === "sent" ? styles.filterTabActive : ""
                    }`}
                  >
                    보낸 요청
                  </button>
                  <button
                    ref={(el) => {
                      filterTabButtonRefs.current["received"] = el;
                    }}
                    onClick={() => setFilter("received")}
                    className={`${styles.filterTab} ${
                      filter === "received" ? styles.filterTabActive : ""
                    }`}
                  >
                    받은 요청
                  </button>
                </div>

                <div className={styles.searchWrapper}>
                  <Search className={styles.searchIcon} size={20} />
                  <input
                    type="text"
                    placeholder="무엇이든 찾아보세요"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className={styles.searchInput}
                  />
                </div>
              </div>
            </div>

            {/* 요청 목록 */}
            <div className={styles.requestsCard}>
              {loading ? (
                <div className={styles.loadingContainer}>
                  <div className={styles.spinner}></div>
                  <p className={styles.loadingText}>로딩 중...</p>
                </div>
              ) : filteredRequests.length === 0 ? (
                <div className={styles.emptyState}>
                  <div className={styles.emptyIcons}>
                    <div className={styles.emptyIconWrapper}>
                      <FileText className={styles.emptyIcon} size={32} />
                    </div>
                    <div className={styles.emptyIconWrapper}>
                      <Clock className={styles.emptyIcon} size={32} />
                    </div>
                    <div className={styles.emptyIconWrapper}>
                      <User className={styles.emptyIcon} size={32} />
                    </div>
                  </div>
                  <h3 className={styles.emptyTitle}>아직 요청이 없습니다</h3>
                  <p className={styles.emptyDescription}>
                    {filter === "sent"
                      ? "새 요청 작성 버튼을 클릭하여 첫 번째 업무협조요청을 생성하세요"
                      : filter === "received"
                      ? "받은 요청이 없습니다."
                      : "새 요청 작성 버튼을 클릭하여 첫 번째 업무협조요청을 생성하세요"}
                  </p>
                  <button
                    onClick={() => setShowCreateModal(true)}
                    className={styles.emptyActionButton}
                  >
                    <Plus size={16} />
                    시작하기
                  </button>
                </div>
              ) : (
                <div className={styles.requestsList}>
                  {currentRequests.map((request) => (
                    <div 
                      key={request.id} 
                      className={styles.requestListItem}
                      onClick={() => handleViewDetail(request)}
                    >
                      <div className={styles.listItemContent}>
                        <div className={styles.listItemLeft}>
                          <h3 className={styles.listItemTitle}>{request.title}</h3>
                          <div className={styles.listItemMeta}>
                            <span className={styles.listItemMetaItem}>
                              <User size={14} />
                              {request.requester_id === user.id
                                ? request.recipient_name
                                : request.requester_name}
                            </span>
                            <span className={styles.listItemMetaItem}>
                              <Calendar size={14} />
                              {request.deadline
                                ? new Date(request.deadline).toLocaleDateString("ko-KR").replace(/\./g, '-').replace(/-$/, '')
                                : request.deadline_end
                                ? new Date(request.deadline_end).toLocaleDateString("ko-KR").replace(/\./g, '-').replace(/-$/, '')
                                : "미설정"}
                            </span>
                          </div>
                        </div>
                        <div className={styles.listItemRight}>
                          {getStatusBadge(request.status)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 페이지네이션 */}
            {filteredRequests.length > 0 && totalPages > 1 && (
              <div className={styles.pagination}>
                <div className={styles.paginationContainer}>
                  <button
                    onClick={() => handlePageChange(currentPage - 1)}
                    disabled={currentPage === 1}
                    className={styles.navButton}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 24 24"
                      className="line-icon"
                    >
                      <path
                        d="M14.3 17.4c-.2 0-.5-.1-.6-.3l-4.5-4.5c-.4-.4-.4-.9 0-1.3l4.5-4.5c.4-.4.9-.4 1.3 0s.4.9 0 1.3L11 12l3.9 3.9c.4.4.4.9 0 1.3-.2.1-.4.2-.6.2z"
                        fill="#a8b2bc"
                      ></path>
                    </svg>
                  </button>

                  {/* 페이지 번호 (현재 페이지 기준 10개씩) */}
                  {(() => {
                    const startPage = Math.floor((currentPage - 1) / 10) * 10 + 1;
                    const endPage = Math.min(startPage + 9, totalPages);

                    return (
                      <>
                        {startPage > 1 && (
                          <>
                            <button
                              onClick={() => handlePageChange(1)}
                              className={`${styles.pageButton} ${styles.pageButtonInactive}`}
                            >
                              1
                            </button>
                            <span className={styles.ellipsis}>...</span>
                          </>
                        )}
                        {Array.from(
                          { length: endPage - startPage + 1 },
                          (_, i) => startPage + i
                        ).map((page) => (
                          <button
                            key={page}
                            onClick={() => handlePageChange(page)}
                            className={`${styles.pageButton} ${
                              currentPage === page
                                ? styles.pageButtonActive
                                : styles.pageButtonInactive
                            }`}
                          >
                            {page}
                          </button>
                        ))}
                        {endPage < totalPages && (
                          <>
                            <span className={styles.ellipsis}>...</span>
                            <button
                              onClick={() => handlePageChange(totalPages)}
                              className={`${styles.pageButton} ${styles.pageButtonInactive}`}
                            >
                              {totalPages}
                            </button>
                          </>
                        )}
                      </>
                    );
                  })()}

                  <button
                    onClick={() => handlePageChange(currentPage + 1)}
                    disabled={currentPage === totalPages}
                    className={styles.navButton}
                  >
                    <span
                      className="icon p-icon"
                      aria-hidden="false"
                      role="presentation"
                      style={{ height: "24px", width: "24px", minWidth: "24px" }}
                    >
                      <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                        <path
                          d="m9.733 17.342c-.23 0-.46-.088-.636-.264-.352-.352-.352-.922 0-1.273l3.896-3.896-3.867-3.867c-.352-.351-.352-.921 0-1.272.352-.352.921-.352 1.272 0l4.504 4.503c.169.168.264.397.264.636s-.096.468-.264.636l-4.534 4.533c-.176.176-.406.264-.636.264z"
                          fill="#b0b8c1"
                        ></path>
                      </svg>
                    </span>
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {/* 서비스 카탈로그 탭 컨텐츠 */}
        {activeMainTab === "catalog" && (
          <div className={styles.servicesSection}>
            {/* 안내 메시지 */}
            <div style={{
              padding: "1rem 1.5rem",
              marginBottom: "2rem",
              backgroundColor: "#fff3cd",
              border: "1px solid #ffc107",
              borderRadius: "0.75rem",
              display: "flex",
              alignItems: "center",
              gap: "0.75rem",
              maxWidth: "1200px"
            }}>
              <AlertTriangle size={20} style={{ color: "#856404", flexShrink: 0 }} />
              <p style={{
                margin: 0,
                color: "#856404",
                fontSize: "0.9375rem",
                lineHeight: "1.5"
              }}>
                현재 서비스 카탈로그의 신청 기능은 준비 중입니다. 서비스 신청이 필요하시면 <strong>&quot;새 요청 작성&quot;</strong> 버튼을 통해 직접 요청을 작성해주세요.
              </p>
            </div>
            <div className={styles.servicesContainer}>
              {mainSections.map((section) => {
                // 각 섹션마다 서비스 4개만 가져오기
                const displayServices = section.services.slice(0, 4);

                // 섹션별 배경색 설정
                const getSectionBgColor = (sectionId: string) => {
                  if (sectionId === "section1") {
                    return { backgroundColor: "rgba(135, 206, 250, 0.3)" }; // skyblue 형광펜 느낌
                  } else if (sectionId === "section2") {
                    return { backgroundColor: "rgba(255, 182, 193, 0.3)" }; // 분홍색 형광펜 느낌
                  } else if (sectionId === "section3") {
                    return { backgroundColor: "rgba(255, 255, 0, 0.3)" }; // 노란색 형광펜 느낌
                  }
                  return {};
                };

                // 제목에서 특정 텍스트만 배경색 적용
                const renderTitleWithHighlight = (title: string, sectionId: string) => {
                  const parts = title.split('<br/>');
                  const bgColor = getSectionBgColor(sectionId);
                  
                  if (sectionId === "section1") {
                    // "신입 영업사원"만 배경색
                    return parts.map((part, index) => {
                      if (part.includes("신입 영업사원")) {
                        const beforeText = part.substring(0, part.indexOf("신입 영업사원"));
                        const highlightText = "신입 영업사원";
                        const afterText = part.substring(part.indexOf("신입 영업사원") + highlightText.length);
                        return (
                          <span key={index}>
                            {beforeText}
                            <span style={bgColor}>{highlightText}</span>
                            {afterText}
                            {index < parts.length - 1 && <br />}
                          </span>
                        );
                      }
                      return (
                        <span key={index}>
                          {part}
                          {index < parts.length - 1 && <br />}
                        </span>
                      );
                    });
                  } else if (sectionId === "section2") {
                    // "경력 영업사원"만 배경색
                    return parts.map((part, index) => {
                      if (part.includes("경력 영업사원")) {
                        const beforeText = part.substring(0, part.indexOf("경력 영업사원"));
                        const highlightText = "경력 영업사원";
                        const afterText = part.substring(part.indexOf("경력 영업사원") + highlightText.length);
                        return (
                          <span key={index}>
                            {beforeText}
                            <span style={bgColor}>{highlightText}</span>
                            {afterText}
                            {index < parts.length - 1 && <br />}
                          </span>
                        );
                      }
                      return (
                        <span key={index}>
                          {part}
                          {index < parts.length - 1 && <br />}
                        </span>
                      );
                    });
                  } else if (sectionId === "section3") {
                    // "관리자"만 배경색
                    return parts.map((part, index) => {
                      if (part.includes("관리자")) {
                        const beforeText = part.substring(0, part.indexOf("관리자"));
                        const highlightText = "관리자";
                        const afterText = part.substring(part.indexOf("관리자") + highlightText.length);
                        return (
                          <span key={index}>
                            {beforeText}
                            <span style={bgColor}>{highlightText}</span>
                            {afterText}
                            {index < parts.length - 1 && <br />}
                          </span>
                        );
                      }
                      return (
                        <span key={index}>
                          {part}
                          {index < parts.length - 1 && <br />}
                        </span>
                      );
                    });
                  }
                  
                  // 기본 렌더링
                  return parts.map((part, index, array) => (
                    <span key={index}>
                      {part}
                      {index < array.length - 1 && <br />}
                    </span>
                  ));
                };

                return (
                  <div key={section.id} className={styles.sectionRow}>
                    {/* 왼쪽: 섹션 제목 */}
                    <div className={styles.sectionLeft}>
                      <h2 
                        className={`${styles.sectionTitle} ${
                          selectedMainSection === section.id ? styles.sectionTitleActive : ""
                        }`}
                        onClick={() => setSelectedMainSection(section.id)}
                      >
                        {renderTitleWithHighlight(section.title, section.id)}
                      </h2>
                    </div>

                    {/* 오른쪽: 서비스 4개만 표시 */}
                    <ul className={styles.servicesRight}>
                      {displayServices.map((service) => (
                        <li key={service.id} className={styles.serviceListItem}>
                          <Link
                            href={`/work-cooperation/${service.id}`}
                            className={styles.serviceCard}
                          >
                            <div className={styles.serviceImageWrapper}>
                              <img 
                                src={service.id === "design-landing-page" ? "/images/landingsample.png" : "/images/edu.png"}
                                alt={service.title}
                                className={styles.serviceImage}
                              />
                            </div>
                            <div className={styles.serviceTextContent}>
                              <h3 className={styles.serviceTitle}>{service.title}</h3>
                              <p className={styles.serviceDescription}>{service.description}</p>
                            </div>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        )}

       
      </div>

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
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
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
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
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

      {/* 응답 모달 */}
      {showResponseModal && selectedRequest && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent}>
            <div className={styles.modalHeader}>
              <div className={styles.modalTitleSection}>
                <h3 className={styles.modalTitle}>
                  {selectedRequest.response_message ? "응답 수정" : "요청 응답"}
                </h3>
                <p className={styles.modalSubtitle}>
                  {selectedRequest.response_message 
                    ? "응답 내용과 상태를 수정할 수 있습니다"
                    : "요청에 대한 응답을 작성해주세요"}
                </p>
              </div>
              <button
                className={styles.modalCloseButton}
                onClick={() => {
                  setShowResponseModal(false);
                  setResponseData({ status: "approved", response_message: "" });
                }}
              >
                <X size={20} />
              </button>
            </div>

            <div className={styles.modalForm}>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>응답 상태</label>
                <select
                  value={responseData.status}
                  onChange={(e) =>
                    setResponseData({
                      ...responseData,
                      status: e.target.value as any,
                    })
                  }
                  className={styles.formSelect}
                >
                  <option value="approved">진행중</option>
                  <option value="rejected">거절</option>
                  <option value="on_hold">보류</option>
                </select>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>응답 메시지</label>
                <textarea
                  value={responseData.response_message}
                  onChange={(e) =>
                    setResponseData({
                      ...responseData,
                      response_message: e.target.value,
                    })
                  }
                  rows={4}
                  className={styles.formTextarea}
                  placeholder="응답 메시지를 입력하세요"
                />
              </div>
            </div>

            <div className={styles.modalActions}>
              <button
                onClick={() => setShowResponseModal(false)}
                className={`${styles.modalButton} ${styles.cancelButton}`}
              >
                취소
              </button>
              <button
                onClick={handleRespond}
                disabled={responding}
                className={`${styles.modalButton} ${styles.submitButton}`}
              >
                {responding 
                  ? "처리 중..." 
                  : selectedRequest.response_message 
                    ? "수정 완료" 
                    : "응답"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 상세 내용 모달 */}
      {showDetailModal && selectedRequest && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent}>
            <div className={styles.modalHeader}>
              <div className={styles.modalTitleSection}>
                <h2 className={styles.modalTitle}>요청 상세 내용</h2>
                <p className={styles.modalSubtitle}>
                  업무협조요청의 상세 정보를 확인하세요
                </p>
              </div>
              <button
                onClick={() => setShowDetailModal(false)}
                className={styles.modalCloseButton}
              >
                <X size={20} />
              </button>
            </div>

            <div className={styles.detailContent}>
              {/* 제목 */}
              <div className={styles.detailHeader}>
                <h1 className={styles.detailTitle}>{selectedRequest.title}</h1>
              </div>

              {/* 요청 정보 */}
              <div className={styles.detailInfoGrid}>
                <div className={styles.detailInfoItem}>
                  <div className={styles.detailInfoLabel}>
                    
                    요청 부서
                  </div>
                  <div className={styles.detailInfoValue}>
                    {selectedRequest.department || "미설정"}
                  </div>
                </div>

                <div className={styles.detailInfoItem}>
                  <div className={styles.detailInfoLabel}>
                    
                    마감일
                  </div>
                  <div className={styles.detailInfoValue}>
                    {selectedRequest.deadline 
                      ? new Date(selectedRequest.deadline).toLocaleDateString("ko-KR").replace(/\./g, '-').replace(/-$/, '')
                      : selectedRequest.deadline_end 
                      ? new Date(selectedRequest.deadline_end).toLocaleDateString("ko-KR").replace(/\./g, '-').replace(/-$/, '')
                      : "미설정"
                    }
                    {(() => {
                      const deadlineEnd = selectedRequest.deadline || selectedRequest.deadline_end;
                      if (!deadlineEnd) return null;
                      
                      const deadline = new Date(deadlineEnd);
                      const now = new Date();
                      const diffTime = deadline.getTime() - now.getTime();
                      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                      
                      if (diffDays < 0) {
                        return <span className={styles.deadlineText}> (마감됨)</span>;
                      } else if (diffDays === 0) {
                        return <span className={styles.deadlineText}> (D-0)</span>;
                      } else {
                        return <span className={styles.deadlineText}> (D-{diffDays})</span>;
                      }
                    })()}
                  </div>
                </div>

                <div className={styles.detailInfoItem}>
                  <div className={styles.detailInfoLabel}>
                    
                    담당자
                  </div>
                  <div className={styles.detailInfoValue}>
                    <span className={styles.assigneeTag}>{selectedRequest.recipient_name}</span>
                  </div>
                </div>
              </div>

              {/* 요청 내용 */}
              <div className={styles.detailDescriptionSection}>
                <h3 className={styles.detailDescriptionTitle}>요청 내용</h3>
                <div className={styles.detailDescriptionBox}>
                  {selectedRequest.description}
                </div>
              </div>

              {/* 응답 내용 */}
              {selectedRequest.response_message && (
                <div className={styles.detailResponseSection}>
                  <h3 className={styles.detailResponseTitle}>응답 내용</h3>
                  <div className={styles.detailResponseBox}>
                    {selectedRequest.response_message}
                  </div>
                </div>
              )}
            </div>

            <div className={styles.modalActions}>
              {selectedRequest.requester_id === user?.id && (
                <button
                  onClick={() => handleEditRequest(selectedRequest)}
                  className={`${styles.modalButton} ${styles.editButton}`}
                >
                  수정하기
                </button>
              )}
              {selectedRequest.recipient_id === user?.id && (
                <>
                  {selectedRequest.status === "pending" && (
                    <button
                      onClick={() => {
                        setShowDetailModal(false);
                        setShowResponseModal(true);
                        setResponseData({
                          status: "approved",
                          response_message: "",
                        });
                      }}
                      className={`${styles.modalButton} ${styles.submitButton}`}
                    >
                      <MessageSquare size={16} />
                      답변하기
                    </button>
                  )}
                  {(selectedRequest.status === "approved" || selectedRequest.response_message) && (
                    <>
                      <button
                        onClick={() => {
                          setShowDetailModal(false);
                          setShowResponseModal(true);
                          setResponseData({
                            status: selectedRequest.status as "approved" | "rejected" | "on_hold",
                            response_message: selectedRequest.response_message || "",
                          });
                        }}
                        className={`${styles.modalButton} ${styles.editButton}`}
                      >
                       
                        응답 수정
                      </button>
                      {selectedRequest.status !== "completed" && (
                        <button
                          onClick={() => handleStatusUpdate(selectedRequest.id, "completed")}
                          className={`${styles.modalButton} ${styles.submitButton}`}
                        >
                          <CheckCircle size={16} />
                          완료 처리
                        </button>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 수정 모달 */}
      {showEditModal && selectedRequest && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent}>
            <div className={styles.modalHeader}>
              <div className={styles.modalTitleSection}>
                <h2 className={styles.modalTitle}>요청 수정</h2>
                <p className={styles.modalSubtitle}>
                  업무협조요청을 수정하세요
                </p>
              </div>
              <button
                onClick={() => setShowEditModal(false)}
                className={styles.modalCloseButton}
              >
                <X size={20} />
              </button>
            </div>

            <div className={styles.modalForm}>
              <div className={styles.formRow}>
                <label className={styles.formLabel}>
                  요청 제목 <span className={styles.required}>*</span>
                </label>
                <input
                  type="text"
                  value={editData.title}
                  onChange={(e) => setEditData({...editData, title: e.target.value})}
                  className={styles.formInput}
                  placeholder="예: 마케팅 자료 검토 요청"
                />
              </div>

              <div className={styles.formRow}>
                <label className={styles.formLabel}>
                  요청 부서 <span className={styles.required}>*</span>
                </label>
                <div className={styles.recipientSearchContainer} data-dropdown>
                  <input
                    type="text"
                    value={editBranchSearch}
                    onChange={handleEditBranchSearch}
                    onFocus={() => setShowEditBranchDropdown(true)}
                    className={styles.recipientSearchInput}
                    placeholder="부서를 검색하세요"
                  />
                  {showEditBranchDropdown && (
                    <div className={styles.recipientDropdown}>
                      {editFilteredBranches.length > 0 ? (
                        editFilteredBranches.map((branch, index) => (
                          <div
                            key={index}
                            className={styles.recipientOption}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setEditData({...editData, department: branch});
                              setEditBranchSearch(branch);
                              setShowEditBranchDropdown(false);
                            }}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setEditData({...editData, department: branch});
                              setEditBranchSearch(branch);
                              setShowEditBranchDropdown(false);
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

              <div className={styles.formRow}>
                <label className={styles.formLabel}>
                  마감일 <span className={styles.required}>*</span>
                </label>
                <div className={styles.recipientSearchContainer}>
                  <input
                    type="date"
                    value={editData.deadline}
                    onChange={(e) => setEditData({...editData, deadline: e.target.value})}
                    className={styles.formInput}
                    min={new Date().toISOString().split('T')[0]}
                  />
                </div>
              </div>

              <div className={styles.formRow}>
                <label className={styles.formLabel}>
                  담당자 <span className={styles.required}>*</span>
                </label>
                <div className={styles.recipientSearchContainer} data-dropdown>
                  <input
                    type="text"
                    value={editRecipientSearch}
                    onChange={handleEditRecipientSearch}
                    onFocus={() => setShowEditRecipientDropdown(true)}
                    className={styles.recipientSearchInput}
                    placeholder="담당자 이름, 이메일로 검색..."
                  />
                  {showEditRecipientDropdown && (
                    <div className={styles.recipientDropdown}>
                      {editFilteredUsers.length > 0 ? (
                        editFilteredUsers.map((user) => (
                          <div
                            key={user.id}
                            className={styles.recipientOption}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleEditRecipientSelect(user);
                            }}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              handleEditRecipientSelect(user);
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

              <div className={styles.formRow}>
                <label className={styles.formLabel}>
                  상세 내용
                </label>
                <textarea
                  value={editData.description}
                  onChange={(e) => setEditData({...editData, description: e.target.value})}
                  rows={3}
                  className={styles.formTextarea}
                  placeholder="요청 내용을 자세히 작성해주세요"
                />
              </div>
            </div>

            <div className={styles.modalActions}>
              <button
                onClick={() => setShowEditModal(false)}
                className={`${styles.modalButton} ${styles.cancelButton}`}
              >
                취소
              </button>
              <button
                onClick={handleUpdateRequest}
                disabled={editing}
                className={`${styles.modalButton} ${styles.submitButton}`}
              >
                {editing ? "수정 중..." : "수정 완료"}
              </button>
            </div>
          </div>
        </div>
      )}

      </div>
    </ThemeWrapper>
    </MaintenanceGuard>
  );
}
