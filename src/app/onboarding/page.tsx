"use client";

import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import { useEffect, useState, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { logger } from "@/lib/logger";
import {
  checkOnboardingStatus,
  checkProfileComplete,
  completeOnboardingStep,
  type OnboardingStatus,
} from "@/lib/onboarding";
import { CheckCircle, Download, Bell, Lock, User, Search, FileText, ChevronLeft, ChevronRight, ArrowRight, Image as ImageIcon, Upload } from "lucide-react";
import { ThemeWrapper } from "@/components/ThemeWrapper";
import Image from "next/image";

interface ProfileFormData {
  hireDate: string;
  bank: string;
  bankAccount: string;
  contact: string;
  address: string;
  detailAddress: string;
  residentNumber: string;
  emergencyContact: string;
}

export default function OnboardingPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [onboardingStatus, setOnboardingStatus] = useState<OnboardingStatus | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  const [activeTab, setActiveTab] = useState<"basic" | "avatar" | "password" | "program">("basic");
  const [formData, setFormData] = useState<ProfileFormData>({
    hireDate: "",
    bank: "",
    bankAccount: "",
    contact: "",
    address: "",
    detailAddress: "",
    residentNumber: "",
    emergencyContact: "",
  });
  const [passwordData, setPasswordData] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [isSaving, setIsSaving] = useState(false);
  const [isSearchingAddress, setIsSearchingAddress] = useState(false);
  const [isResidentNumberFocused, setIsResidentNumberFocused] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [contactError, setContactError] = useState("");
  const [bankAccountError, setBankAccountError] = useState("");
  const [residentNumberError, setResidentNumberError] = useState("");
  const [emergencyContactError, setEmergencyContactError] = useState("");
  const [passwordMatchError, setPasswordMatchError] = useState("");
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [selectedAvatarFile, setSelectedAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const isInitialLoadRef = useRef(true);
  const hasVisitedOtherTabRef = useRef(false);
  const [isProgramDownloaded, setIsProgramDownloaded] = useState(false);
  const [residentCertificateFile, setResidentCertificateFile] = useState<File | null>(null);
  const [bankStatementFile, setBankStatementFile] = useState<File | null>(null);
  const [isUploadingResidentCertificate, setIsUploadingResidentCertificate] = useState(false);
  const [isUploadingBankStatement, setIsUploadingBankStatement] = useState(false);
  const [residentCertificateUrl, setResidentCertificateUrl] = useState<string | null>(null);
  const [bankStatementUrl, setBankStatementUrl] = useState<string | null>(null);
  const [showSplash, setShowSplash] = useState(true);
  const [contentVisible, setContentVisible] = useState(false);
  const splashStartRef = useRef<number | null>(null);
  const MIN_SPLASH_MS = 2000; // 최소 2초 노출
  const preloaderRef = useRef<HTMLDivElement>(null);
  const loaderTextRef = useRef<HTMLSpanElement>(null);

  // 은행 목록
  const banks = [
    "KB국민은행",
    "신한은행",
    "우리은행",
    "하나은행",
    "NH농협은행",
    "IBK기업은행",
    "카카오뱅크",
    "토스뱅크",
    "새마을금고",
    "신협",
    "우체국",
    "SC제일은행",
    "한국씨티은행",
    "KDB산업은행",
    "BNK부산은행",
    "DGB대구은행",
    "전북은행",
    "경남은행",
    "광주은행",
    "제주은행",
  ];

  // 주민번호 포맷팅
  const formatResidentNumber = (value: string) => {
    const numbers = value.replace(/[^0-9]/g, '');
    if (numbers.length <= 6) {
      return numbers;
    } else {
      return numbers.slice(0, 6) + '-' + numbers.slice(6, 13);
    }
  };

  // 전화번호 포맷팅
  const formatPhoneNumber = (value: string) => {
    const numbers = value.replace(/[^0-9]/g, '');
    if (numbers.startsWith('010')) {
      if (numbers.length <= 3) {
        return numbers;
      } else if (numbers.length <= 7) {
        return numbers.slice(0, 3) + '-' + numbers.slice(3);
      } else {
        return numbers.slice(0, 3) + '-' + numbers.slice(3, 7) + '-' + numbers.slice(7, 11);
      }
    } else {
      if (numbers.length <= 2) {
        return numbers;
      } else if (numbers.length <= 6) {
        return numbers.slice(0, 2) + '-' + numbers.slice(2);
      } else {
        return numbers.slice(0, 2) + '-' + numbers.slice(2, 6) + '-' + numbers.slice(6, 10);
      }
    }
  };

  // 연락처 형식 검증 (010-XXXX-XXXX)
  const isValidContactFormat = (contact: string): boolean => {
    const numbers = contact.replace(/[^0-9]/g, '');
    return numbers.startsWith('010') && numbers.length === 11;
  };

  // 주민번호 형식 검증 (000000-0000000)
  const isValidResidentNumberFormat = (residentNumber: string): boolean => {
    const numbers = residentNumber.replace(/[^0-9]/g, '');
    return numbers.length === 13;
  };

  // 주소 검색
  const searchAddress = () => {
    setIsSearchingAddress(true);
    try {
      if (typeof window !== 'undefined' && (window as any).daum && (window as any).daum.Postcode) {
        new (window as any).daum.Postcode({
          oncomplete: (data: any) => {
            const fullAddress = data.address;
            const extraAddress = data.addressType === 'R' ? data.bname + data.buildingName : '';
            const finalAddress = fullAddress + (extraAddress ? ' ' + extraAddress : '');
            
            setFormData({
              ...formData,
              address: finalAddress,
            });
            setIsSearchingAddress(false);
          },
          onclose: () => {
            setIsSearchingAddress(false);
          }
        }).open();
      } else {
        const script = document.createElement('script');
        script.src = '//t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';
        script.onload = () => {
          new (window as any).daum.Postcode({
            oncomplete: (data: any) => {
              const fullAddress = data.address;
              const extraAddress = data.addressType === 'R' ? data.bname + data.buildingName : '';
              const finalAddress = fullAddress + (extraAddress ? ' ' + extraAddress : '');
              
              setFormData({
                ...formData,
                address: finalAddress,
              });
              setIsSearchingAddress(false);
            },
            onclose: () => {
              setIsSearchingAddress(false);
            }
          }).open();
        };
        document.head.appendChild(script);
      }
    } catch (error) {
      console.error('주소 검색 오류:', error);
      setIsSearchingAddress(false);
    }
  };

  useEffect(() => {
    if (!isLoading && !user) {
      router.push("/auth/login");
    }
  }, [user, isLoading, router]);

  // 입력값 초기화 함수 (필요한 경우에만 사용)
  const resetFormData = () => {
    setFormData({
      hireDate: "",
      bank: "",
      bankAccount: "",
      contact: "",
      address: "",
      detailAddress: "",
      residentNumber: "",
      emergencyContact: "",
    });
    setPasswordData({
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    });
    setAvatarUrl(null);
    setSelectedAvatarFile(null);
    setAvatarPreview(null);
  };

  // 저장된 프로필 데이터 로드
  const loadProfileData = async () => {
    if (!user) return;

    try {
      const { data: profileData, error } = await supabase
        .from("user_profiles")
        .select("hire_date, bank, bank_account, contact, address, detail_address, resident_number, emergency_contact, resident_certificate, bank_statement")
        .eq("user_id", user.id)
        .single();

      if (error && error.code !== 'PGRST116') { // PGRST116은 데이터가 없을 때의 에러
        logger.error("프로필 데이터 로드 오류:", error);
        return;
      }

      // 저장된 데이터가 있으면 폼에 로드
      if (profileData) {
        setFormData({
          hireDate: profileData.hire_date || "",
          bank: profileData.bank || "",
          bankAccount: profileData.bank_account || "",
          contact: profileData.contact || "",
          address: profileData.address || "",
          detailAddress: profileData.detail_address || "",
          residentNumber: profileData.resident_number || "",
          emergencyContact: profileData.emergency_contact || "",
        });
        setResidentCertificateUrl(profileData.resident_certificate || null);
        setBankStatementUrl(profileData.bank_statement || null);
      }
    } catch (error) {
      logger.error("프로필 데이터 로드 중 예외 발생:", error);
    }
  };

  const loadOnboardingStatus = async () => {
    if (!user) return;

    try {
      const status = await checkOnboardingStatus(user.id);
      setOnboardingStatus(status);
      // 프로그램 다운로드 상태는 동기화하지 않음 (아이콘을 눌러야만 완료되도록)
      // 온보딩 진입 시 무조건 기본정보 탭부터 시작하므로 여기서는 탭 변경하지 않음
    } catch (error) {
      logger.error("온보딩 상태 로드 오류:", error);
    } finally {
      setIsChecking(false);
    }
  };

  // 스플래시 최소 노출 시간 보장
  useEffect(() => {
    if (isChecking || isLoading) {
      if (splashStartRef.current === null) {
        splashStartRef.current = Date.now();
      }
      setShowSplash(true);
      return;
    }

    const startedAt = splashStartRef.current ?? Date.now();
    const elapsed = Date.now() - startedAt;
    const remaining = Math.max(0, MIN_SPLASH_MS - elapsed);

    const timer = setTimeout(() => {
      setShowSplash(false);
      setContentVisible(true);
      splashStartRef.current = null;
    }, remaining + 800); // 애니메이션 종료 약간 여유

    return () => clearTimeout(timer);
  }, [isChecking, isLoading]);

  useEffect(() => {
    if (user) {
      // 온보딩 진입 시 무조건 기본정보 탭부터 시작
      setActiveTab("basic");
      // 처음 진입할 때는 온보딩 상태만 로드 (프로필 데이터는 로드하지 않음)
      if (isInitialLoadRef.current) {
        loadOnboardingStatus();
        isInitialLoadRef.current = false;
      }
    }
  }, [user]);

  // activeTab이 변경될 때 처리
  useEffect(() => {
    // 기본정보 탭으로 돌아올 때, 그리고 이미 다른 탭에 갔다 온 경우에만 데이터 로드
    if (activeTab === "basic" && hasVisitedOtherTabRef.current && user) {
      loadProfileData();
    }
    // 프로그램 다운로드 탭에 처음 들어올 때는 상태 초기화
    if (activeTab === "program") {
      setIsProgramDownloaded(false);
    }
    // 다른 탭으로 이동한 경우 플래그 설정
    if (activeTab !== "basic") {
      hasVisitedOtherTabRef.current = true;
    }
  }, [activeTab, user]);


  // 등본 파일 업로드 핸들러
  const handleResidentCertificateUpload = async (file: File) => {
    if (!user) return;

    setIsUploadingResidentCertificate(true);
    try {
      const fileExt = file.name.split(".").pop();
      const fileName = `resident-certificates/${user.id}-${Date.now()}.${fileExt}`;

      const arrayBuffer = await file.arrayBuffer();
      const blobToUpload = new Blob([arrayBuffer], {
        type: file.type,
      });

      const { data, error } = await supabase.storage
        .from("user-documents")
        .upload(fileName, blobToUpload, {
          contentType: file.type || 'application/pdf',
          cacheControl: "3600",
          upsert: false,
        });

      if (error) {
        logger.error("등본 업로드 오류:", error);
        alert(`등본 업로드 실패: ${error.message}`);
        setIsUploadingResidentCertificate(false);
        return;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from("user-documents").getPublicUrl(fileName);

      const { error: updateError } = await supabase
        .from("user_profiles")
        .upsert(
          {
            user_id: user.id,
            resident_certificate: publicUrl,
          },
          {
            onConflict: "user_id",
          }
        );

      if (updateError) {
        logger.error("데이터베이스 업데이트 오류:", updateError);
        alert(`등본 저장 실패: ${updateError.message}`);
        setIsUploadingResidentCertificate(false);
        return;
      }

      setResidentCertificateUrl(publicUrl);
      setResidentCertificateFile(null);
      alert("등본이 업로드되었습니다.");
    } catch (error) {
      logger.error("등본 업로드 오류:", error);
      alert("등본 업로드 중 오류가 발생했습니다.");
    } finally {
      setIsUploadingResidentCertificate(false);
    }
  };

  // 통장사본 파일 업로드 핸들러
  const handleBankStatementUpload = async (file: File) => {
    if (!user) return;

    setIsUploadingBankStatement(true);
    try {
      const fileExt = file.name.split(".").pop();
      const fileName = `bank-statements/${user.id}-${Date.now()}.${fileExt}`;

      const arrayBuffer = await file.arrayBuffer();
      const blobToUpload = new Blob([arrayBuffer], {
        type: file.type,
      });

      const { data, error } = await supabase.storage
        .from("user-documents")
        .upload(fileName, blobToUpload, {
          contentType: file.type || 'application/pdf',
          cacheControl: "3600",
          upsert: false,
        });

      if (error) {
        logger.error("통장사본 업로드 오류:", error);
        alert(`통장사본 업로드 실패: ${error.message}`);
        setIsUploadingBankStatement(false);
        return;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from("user-documents").getPublicUrl(fileName);

      const { error: updateError } = await supabase
        .from("user_profiles")
        .upsert(
          {
            user_id: user.id,
            bank_statement: publicUrl,
          },
          {
            onConflict: "user_id",
          }
        );

      if (updateError) {
        logger.error("데이터베이스 업데이트 오류:", updateError);
        alert(`통장사본 저장 실패: ${updateError.message}`);
        setIsUploadingBankStatement(false);
        return;
      }

      setBankStatementUrl(publicUrl);
      setBankStatementFile(null);
      alert("통장사본이 업로드되었습니다.");
    } catch (error) {
      logger.error("통장사본 업로드 오류:", error);
      alert("통장사본 업로드 중 오류가 발생했습니다.");
    } finally {
      setIsUploadingBankStatement(false);
    }
  };

  const handleSaveBasicInfo = async () => {
    if (!user) return;

    setIsSaving(true);
    try {
      // 필수 필드 검증 (공백 제거 후 체크)
      const trimmedContact = formData.contact?.trim() || "";
      const trimmedEmergencyContact = formData.emergencyContact?.trim() || "";
      const trimmedBankAccount = formData.bankAccount?.trim() || "";
      const trimmedAddress = formData.address?.trim() || "";
      const trimmedDetailAddress = formData.detailAddress?.trim() || "";
      const trimmedResidentNumber = formData.residentNumber?.trim() || "";

      if (
        !formData.hireDate ||
        !formData.bank ||
        !trimmedBankAccount ||
        !trimmedContact ||
        !trimmedAddress ||
        !trimmedDetailAddress ||
        !trimmedResidentNumber ||
        !trimmedEmergencyContact
      ) {
        // 어떤 필드가 비어있는지 확인
        const missingFields: string[] = [];
        if (!formData.hireDate) missingFields.push("입사일자");
        if (!formData.bank) missingFields.push("은행");
        if (!trimmedBankAccount) missingFields.push("계좌번호");
        if (!trimmedContact) missingFields.push("연락처");
        if (!trimmedAddress) missingFields.push("주소");
        if (!trimmedDetailAddress) missingFields.push("상세주소");
        if (!trimmedResidentNumber) missingFields.push("주민번호");
        if (!trimmedEmergencyContact) missingFields.push("비상연락처");
        
        alert(`다음 필드를 입력해주세요: ${missingFields.join(", ")}`);
        setIsSaving(false);
        return;
      }

      // user_profiles 테이블에 저장 또는 업데이트
      const { error: profileError } = await supabase
        .from("user_profiles")
        .upsert({
          user_id: user.id,
          hire_date: formData.hireDate,
          bank: formData.bank,
          bank_account: trimmedBankAccount,
          contact: trimmedContact,
          address: trimmedAddress,
          detail_address: trimmedDetailAddress,
          resident_number: trimmedResidentNumber,
          emergency_contact: trimmedEmergencyContact,
          resident_certificate: residentCertificateUrl,
          bank_statement: bankStatementUrl,
        }, {
          onConflict: 'user_id'
        });

      if (profileError) {
        logger.error("프로필 저장 오류:", profileError);
        alert("프로필 저장 중 오류가 발생했습니다.");
        setIsSaving(false);
        return;
      }

      // 저장된 프로필 데이터 확인
      const { data: savedProfile } = await supabase
        .from("user_profiles")
        .select("hire_date, bank, bank_account, address, detail_address, resident_number, emergency_contact, contact")
        .eq("user_id", user.id)
        .single();

      // 온보딩에서 필요한 필드만 확인 (user_profiles만)
      const onboardingFieldsComplete = 
        savedProfile?.hire_date &&
        savedProfile?.bank &&
        savedProfile?.bank_account?.trim() &&
        savedProfile?.contact?.trim() &&
        savedProfile?.address?.trim() &&
        savedProfile?.detail_address?.trim() &&
        savedProfile?.resident_number?.trim() &&
        savedProfile?.emergency_contact?.trim();

      if (onboardingFieldsComplete) {
        const result = await completeOnboardingStep(user.id, "basic_info");
        
        if (result.success) {
          // 상태 업데이트를 위해 잠시 대기
          await new Promise(resolve => setTimeout(resolve, 300));
          
          // 온보딩 상태 다시 로드하여 프로그래스바 실시간 업데이트
          await loadOnboardingStatus();
          
          // 프로그래스바가 업데이트되도록 상태 강제 갱신
          const updatedStatus = await checkOnboardingStatus(user.id);
          if (updatedStatus) {
            setOnboardingStatus(updatedStatus);
          }
          
          alert("기본정보가 저장되었습니다.");
          // 프로필 이미지 단계로 이동
          setActiveTab("avatar");
          // 비밀번호 필드만 초기화
          setPasswordData({
            currentPassword: "",
            newPassword: "",
            confirmPassword: "",
          });
        }
      } else {
        // 어떤 필드가 비어있는지 확인
        const missingFields: string[] = [];
        if (!savedProfile?.hire_date) missingFields.push("입사일자");
        if (!savedProfile?.bank) missingFields.push("은행");
        if (!savedProfile?.bank_account?.trim()) missingFields.push("계좌번호");
        if (!savedProfile?.contact?.trim()) missingFields.push("연락처");
        if (!savedProfile?.address?.trim()) missingFields.push("주소");
        if (!savedProfile?.detail_address?.trim()) missingFields.push("상세주소");
        if (!savedProfile?.resident_number?.trim()) missingFields.push("주민번호");
        if (!savedProfile?.emergency_contact?.trim()) missingFields.push("비상연락처");
        
        console.log("저장된 프로필 데이터:", savedProfile);
        console.log("누락된 필드:", missingFields);
        
        alert(`저장 후 확인 중 문제가 발견되었습니다. 다음 필드를 확인해주세요: ${missingFields.join(", ")}`);
      }
    } catch (error) {
      logger.error("기본정보 저장 중 예외 발생:", error);
      alert("저장 중 오류가 발생했습니다.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangePassword = async () => {
    if (!user) return;

    if (!passwordData.currentPassword || !passwordData.newPassword || !passwordData.confirmPassword) {
      alert("모든 필드를 입력해주세요.");
      return;
    }

    if (passwordData.newPassword !== passwordData.confirmPassword) {
      alert("새 비밀번호와 확인 비밀번호가 일치하지 않습니다.");
      return;
    }

    if (passwordData.newPassword.length < 6) {
      alert("비밀번호는 최소 6자 이상이어야 합니다.");
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId: user.id,
          currentPassword: passwordData.currentPassword,
          newPassword: passwordData.newPassword,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        alert(errorData.error || "비밀번호 변경 중 오류가 발생했습니다.");
        setIsSaving(false);
        return;
      }

      const result = await completeOnboardingStep(user.id, "password_changed");
      
      if (result.success) {
        // 상태 업데이트를 위해 잠시 대기
        await new Promise(resolve => setTimeout(resolve, 300));
        
        // 온보딩 상태 다시 로드하여 프로그래스바 실시간 업데이트
        await loadOnboardingStatus();
        
        // 프로그래스바가 업데이트되도록 상태 강제 갱신
        const updatedStatus = await checkOnboardingStatus(user.id);
        if (updatedStatus) {
          setOnboardingStatus(updatedStatus);
        }
        
        alert("비밀번호가 변경되었습니다.");
        setPasswordData({
          currentPassword: "",
          newPassword: "",
          confirmPassword: "",
        });
        
        // 프로그램 다운로드 단계로 이동
        setActiveTab("program");
      }
    } catch (error) {
      logger.error("비밀번호 변경 중 예외 발생:", error);
      alert("비밀번호 변경 중 오류가 발생했습니다.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleAvatarFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      alert("파일 크기는 5MB 이하여야 합니다.");
      return;
    }

    const allowedTypes = ["image/jpeg", "image/png", "image/gif", "image/webp"];
    let normalizedMimeType = file.type;
    if (file.type === "image/jpg") {
      normalizedMimeType = "image/jpeg";
    }

    if (!allowedTypes.includes(normalizedMimeType)) {
      alert("지원하지 않는 파일 형식입니다. JPEG, PNG, GIF, WebP만 업로드 가능합니다.");
      return;
    }

    // 파일 선택 및 미리보기 생성
    setSelectedAvatarFile(file);
    const reader = new FileReader();
    reader.onloadend = () => {
      setAvatarPreview(reader.result as string);
    };
    reader.readAsDataURL(file);

    // 이미지 선택 시 바로 업로드 처리
    await handleAvatarUpload(file);
  };

  const handleAvatarUpload = async (file?: File) => {
    const fileToUpload = file || selectedAvatarFile;
    if (!fileToUpload || !user) {
      if (!file) {
        alert("이미지를 선택해주세요.");
      }
      return;
    }

    setIsUploadingAvatar(true);

    try {
      const fileExt = fileToUpload.name.split(".").pop();
      const fileName = `${user.id}-${Date.now()}.${fileExt}`;

      let normalizedMimeType = fileToUpload.type;
      if (fileToUpload.type === "image/jpg") {
        normalizedMimeType = "image/jpeg";
      }

      const arrayBuffer = await fileToUpload.arrayBuffer();
      const blobToUpload = new Blob([arrayBuffer], {
        type: normalizedMimeType,
      });

      const { data, error } = await supabase.storage
        .from("avatars")
        .upload(fileName, blobToUpload, {
          contentType: normalizedMimeType,
          cacheControl: "3600",
          upsert: true,
        });

      if (error) {
        logger.error("Storage 업로드 오류:", error);
        alert(`파일 업로드 실패: ${error.message}`);
        setIsUploadingAvatar(false);
        return;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from("avatars").getPublicUrl(fileName);

      const { error: updateError } = await supabase
        .from("user_profiles")
        .upsert(
          {
            user_id: user.id,
            avatar: publicUrl,
          },
          {
            onConflict: "user_id",
          }
        );

      if (updateError) {
        logger.error("데이터베이스 업데이트 오류:", updateError);
        alert(`프로필 업데이트 실패: ${updateError.message}`);
        setIsUploadingAvatar(false);
        return;
      }

      const finalUrl = `${publicUrl}?t=${Date.now()}`;
      setAvatarUrl(finalUrl);
      setSelectedAvatarFile(null);
      setAvatarPreview(null);
      
      alert("프로필 이미지가 업로드되었습니다.");
    } catch (error) {
      logger.error("Avatar upload error:", error);
      alert("프로필 사진 업로드에 실패했습니다.");
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleSetAvatar = async () => {
    if (!user) return;

    if (!avatarUrl) {
      alert("프로필 이미지를 업로드해주세요.");
      return;
    }

    try {
      // 아직 온보딩 단계가 완료되지 않았다면 완료 처리
      if (!onboardingStatus?.avatar_set) {
        const result = await completeOnboardingStep(user.id, "avatar_set");
        
        if (result.success) {
          // 상태 업데이트를 위해 잠시 대기
          await new Promise(resolve => setTimeout(resolve, 300));
          
          // 온보딩 상태 다시 로드하여 프로그래스바 실시간 업데이트
          await loadOnboardingStatus();
          
          // 프로그래스바가 업데이트되도록 상태 강제 갱신
          const updatedStatus = await checkOnboardingStatus(user.id);
          if (updatedStatus) {
            setOnboardingStatus(updatedStatus);
          }
        }
      }
      
      // 비밀번호 변경 단계로 이동
      setActiveTab("password");
    } catch (error) {
      logger.error("아바타 설정 완료 처리 중 예외 발생:", error);
    }
  };

  const handleDownloadProgram = async () => {
    if (!user) return;

    try {
      // public 폴더에서 프로그램 다운로드
      const downloadUrl = "/downloads/nms-program.exe";
      
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = "nms-program.exe";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      // 다운로드 완료 상태 설정
      setIsProgramDownloaded(true);
      
      // 온보딩 단계 완료 처리
      const result = await completeOnboardingStep(user.id, "program_downloaded");
      
      if (!result.success) {
        alert(result.error || "프로그램 다운로드 완료 처리 중 오류가 발생했습니다.");
        return;
      }

      // 상태 업데이트를 위해 잠시 대기
      await new Promise(resolve => setTimeout(resolve, 300));
      
      // 온보딩 상태 다시 로드하여 프로그래스바 실시간 업데이트
      await loadOnboardingStatus();
      
      // 프로그래스바가 업데이트되도록 상태 강제 갱신
      const updatedStatus = await checkOnboardingStatus(user.id);
      if (updatedStatus) {
        setOnboardingStatus(updatedStatus);
      }
    } catch (error) {
      logger.error("프로그램 다운로드 처리 중 예외 발생:", error);
      alert("프로그램 다운로드 중 오류가 발생했습니다.");
    }
  };

  const handleCompleteOnboarding = async () => {
    if (!user) return;
    
    try {
      // 모든 단계 완료 확인
      const status = await checkOnboardingStatus(user.id);
      if (status && status.program_downloaded) {
        // 온보딩 완료 처리
        const { error } = await supabase
          .from("users")
          .update({ onboarding_completed: true })
          .eq("id", user.id);
        
        if (error) {
          logger.error("온보딩 완료 처리 오류:", error);
        } else {
          alert("온보딩이 완료되었습니다!");
          router.push("/");
        }
      } else {
        alert("모든 단계를 완료해주세요.");
      }
    } catch (error) {
      logger.error("온보딩 완료 처리 중 예외 발생:", error);
      alert("온보딩 완료 처리 중 오류가 발생했습니다.");
    }
  };

  const handleReceiveNotification = async () => {
    if (!user) return;

    try {
      // 알람 수신 단계 완료 처리
      const result = await completeOnboardingStep(user.id, "notification_received");
      
      if (!result.success) {
        alert(result.error || "온보딩 완료 처리 중 오류가 발생했습니다.");
        return;
      }

      // 상태 업데이트를 위해 잠시 대기
      await new Promise(resolve => setTimeout(resolve, 300));
      
      // 온보딩 상태 다시 로드하여 프로그래스바 실시간 업데이트
      await loadOnboardingStatus();
      
      // 프로그래스바가 업데이트되도록 상태 강제 갱신
      const updatedStatus = await checkOnboardingStatus(user.id);
      if (updatedStatus) {
        setOnboardingStatus(updatedStatus);
      }
      
      // 모든 단계 완료 시 메인 페이지로 이동
      if (updatedStatus && updatedStatus.completed) {
        alert("온보딩이 완료되었습니다!");
        router.push("/");
      } else {
        // 완료되지 않았어도 알람 수신 단계는 완료되었으므로 메인 페이지로 이동
        alert("온보딩이 완료되었습니다!");
        router.push("/");
      }
    } catch (error) {
      logger.error("알람 수신 처리 중 예외 발생:", error);
      alert("온보딩 완료 처리 중 오류가 발생했습니다.");
    }
  };

  const splashOverlay = (
    <div
      ref={preloaderRef}
      className="fixed inset-0 bg-[#0e0e0e] flex items-center justify-center z-[9999] overflow-hidden"
    >
      <div className="logo-wrap relative h-28 w-56">
        <Image
          src="/images/logo_white.png"
          alt="Eduvisors"
          fill
          className="object-contain logo-splash"
          priority
        />
      </div>
      <div className="panel" />
      <style jsx>{`
        .logo-wrap {
          animation: logoIn 1.1s ease-out forwards,
                     logoScale 1.2s ease-in-out forwards 0.8s;
        }
        .logo-splash {
          transform-origin: center;
        }
        .panel {
          position: absolute;
          inset: 0;
          background: #000;
          transform: translateY(100%);
          animation: panelUp 1.1s ease-in-out forwards 1.4s;
        }
        @keyframes logoIn {
          0% { transform: translateY(120px); opacity: 0; }
          100% { transform: translateY(0); opacity: 1; }
        }
        @keyframes logoScale {
          0% { transform: scale(1); }
          100% { transform: scale(12); opacity: 0.9; }
        }
        @keyframes panelUp {
          0% { transform: translateY(100%); }
          100% { transform: translateY(0); }
        }
      `}</style>
    </div>
  );

  // activeTab에 따라 현재 단계 결정 (프로그래스바 색칠용)
  const getCurrentStepFromTab = () => {
    switch (activeTab) {
      case "basic":
        return 1;
      case "avatar":
        return 2;
      case "password":
        return 3;
      case "program":
        return 4;
      default:
        return 1;
    }
  };

  const currentStep = getCurrentStepFromTab();
  const totalSteps = 5;

  const steps = [
    { id: 1, title: "기본정보 수정", icon: User, completed: onboardingStatus?.basic_info || false },
    { id: 2, title: "프로필 이미지", icon: ImageIcon, completed: onboardingStatus?.avatar_set !== undefined ? onboardingStatus.avatar_set : false },
    { id: 3, title: "비밀번호 변경", icon: Lock, completed: onboardingStatus?.password_changed || false },
    { id: 4, title: "프로그램 다운로드", icon: Download, completed: onboardingStatus?.program_downloaded || false },
  ];

  return (
    <>
      {showSplash && splashOverlay}
      <ThemeWrapper>
        <div
          className="min-h-screen bg-white transition-opacity duration-700"
          style={{ opacity: contentVisible ? 1 : 0 }}
        >
          <div className="max-w-2xl mx-auto px-6 py-16">
          {/* 온보딩 진행 단계 표시 */}
          <div className="mb-16">
            <div className="flex items-center justify-center gap-2 mb-8">
              {steps.map((step, index) => {
                const Icon = step.icon;
                const isActive = currentStep === step.id;
                const isCompleted = step.completed;
                // 현재 단계 이하만 색칠 (1페이지면 1페이지만 검은색)
                const isColored = step.id <= currentStep;
                // 접근 가능 여부 확인
                const isAccessible = step.id === 1 || 
                  (step.id === 2 && onboardingStatus?.basic_info) ||
                  (step.id === 3 && onboardingStatus?.avatar_set !== undefined ? onboardingStatus.avatar_set : onboardingStatus?.basic_info) ||
                  (step.id === 4 && steps[step.id - 2]?.completed);

                return (
                  <div key={step.id} className="flex items-center">
                    <div className="flex flex-col items-center">
                      <button
                        onClick={() => {
                          if (isAccessible || isCompleted) {
                            if (step.id === 1) setActiveTab("basic");
                            else if (step.id === 2) setActiveTab("avatar");
                            else if (step.id === 3) setActiveTab("password");
                            else if (step.id === 4) setActiveTab("program");
                          }
                        }}
                        disabled={!isAccessible && !isCompleted}
                        className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
                          isColored
                            ? "bg-black text-white cursor-pointer hover:bg-gray-800"
                            : "bg-gray-200 text-gray-400 cursor-not-allowed"
                        }`}
                      >
                        {isCompleted ? (
                          <CheckCircle className="w-5 h-5" />
                        ) : (
                          <Icon className="w-5 h-5" />
                        )}
                      </button>
                      <span
                        className={`text-xs mt-2 font-medium ${
                          isColored
                            ? "text-black"
                            : "text-gray-400"
                        }`}
                      >
                        {step.title}
                      </span>
                    </div>
                    {index < steps.length - 1 && (
                      <div
                        className={`h-0.5 w-12 mx-2 transition-all ${
                          // 현재 단계까지만 연결선도 검은색
                          step.id < currentStep ? "bg-black" : "bg-gray-200"
                        }`}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white">
            {/* 헤더 */}
            <div className="mb-8">
              <h1 className="text-2xl font-bold text-black mb-3">
                {activeTab === "basic" && "기본정보 입력"}
                {activeTab === "avatar" && "프로필 이미지 설정"}
                {activeTab === "password" && "비밀번호 변경"}
                {activeTab === "program" && "프로그램 다운로드"}
              </h1>
              <p className="text-gray-500 text-base">
                {activeTab === "avatar" && "프로필에 사용할 이미지를 업로드해주세요"}
                {activeTab === "password" && "보안을 위해 비밀번호를 변경해주세요"}
                {activeTab === "program" && "NMS 프로그램을 다운로드해주세요"}
              </p>
            </div>

            {/* 컨텐츠 */}
            <div>
              {activeTab === "basic" && (
                <div>
                  <div className="space-y-6">
                    <div className="grid grid-cols-2 gap-6">
                      {/* 1단계: 입사일자, 은행 */}
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          입사일자 <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="date"
                          value={formData.hireDate}
                          onChange={(e) =>
                            setFormData({ ...formData, hireDate: e.target.value })
                          }
                          className="w-full px-4 py-3 border border-gray-300 rounded-lg bg-white text-black focus:border-black focus:outline-none transition-all"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          은행 <span className="text-red-500">*</span>
                        </label>
                        <select
                          value={formData.bank}
                          onChange={(e) =>
                            setFormData({ ...formData, bank: e.target.value })
                          }
                          className="w-full px-4 py-3 border border-gray-300 rounded-lg bg-white text-black appearance-none focus:border-black focus:outline-none transition-all"
                        >
                          <option value="">은행을 선택하세요</option>
                          {banks.map((bank) => (
                            <option key={bank} value={bank}>
                              {bank}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* 2단계: 계좌번호 (입사일자와 은행이 입력되면 나타남) */}
                      {formData.hireDate && formData.bank && (
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-2">
                            계좌번호 <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="text"
                            value={formData.bankAccount}
                            onChange={(e) => {
                              setFormData({ ...formData, bankAccount: e.target.value });
                              // 계좌번호 입력 시 에러 메시지 초기화
                              if (e.target.value.trim()) {
                                setBankAccountError("");
                              }
                            }}
                            onBlur={(e) => {
                              // 포커스가 벗어날 때 검증
                              if (e.target.value.trim() && e.target.value.trim().length < 10) {
                                setBankAccountError("계좌번호를 정확하게 입력해주세요");
                              } else {
                                setBankAccountError("");
                              }
                            }}
                            className="w-full px-4 py-3 border border-gray-300 rounded-lg bg-white text-black focus:border-black focus:outline-none transition-all"
                            placeholder="계좌번호를 입력하세요"
                          />
                          {bankAccountError && (
                            <p className="text-red-500 text-xs mt-1">{bankAccountError}</p>
                          )}
                        </div>
                      )}

                      {/* 3단계: 연락처 (계좌번호가 입력되면 나타남) */}
                      {formData.bankAccount?.trim() && (
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-2">
                            연락처 <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="text"
                            value={formData.contact ? formatPhoneNumber(formData.contact) : ""}
                            onChange={(e) => {
                              const numbers = e.target.value.replace(/[^0-9]/g, '');
                              setFormData({ ...formData, contact: numbers });
                              
                              // 실시간 검증
                              if (numbers && numbers.length > 0) {
                                if (!isValidContactFormat(numbers)) {
                                  setContactError("010-XXXX-XXXX 형식을 완성해주세요");
                                } else {
                                  setContactError("");
                                }
                              } else {
                                setContactError("");
                              }
                            }}
                            onBlur={(e) => {
                              const numbers = e.target.value.replace(/[^0-9]/g, '');
                              if (numbers && numbers.length > 0 && !isValidContactFormat(numbers)) {
                                setContactError("010-XXXX-XXXX 형식을 완성해주세요");
                              } else {
                                setContactError("");
                              }
                            }}
                            className="w-full px-4 py-3 border border-gray-300 rounded-lg bg-white text-black focus:border-black focus:outline-none transition-all"
                            placeholder="010-0000-0000"
                            maxLength={13}
                          />
                          {contactError && (
                            <p className="text-red-500 text-xs mt-1">{contactError}</p>
                          )}
                        </div>
                      )}

                      {/* 4단계: 주소, 상세주소 (연락처가 010-XXXX-XXXX 형식으로 완전히 입력되면 나타남) */}
                      {formData.contact?.trim() && isValidContactFormat(formData.contact) && (
                        <>
                          <div className="col-span-2">
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                              주소 <span className="text-red-500">*</span>
                            </label>
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={formData.address}
                                onChange={(e) =>
                                  setFormData({ ...formData, address: e.target.value })
                                }
                                className="flex-1 px-4 py-3 border border-gray-300 rounded-lg bg-white text-black focus:border-black focus:outline-none transition-all"
                                placeholder="주소를 입력하세요"
                                readOnly
                              />
                              <button
                                type="button"
                                onClick={searchAddress}
                                disabled={isSearchingAddress}
                                className="px-4 py-3 bg-black hover:bg-gray-800 text-white rounded-lg flex items-center gap-2 disabled:opacity-50 transition-all font-medium"
                              >
                                <Search className="w-4 h-4" />
                                주소 찾기
                              </button>
                            </div>
                          </div>

                          <div className="col-span-2">
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                              상세주소 <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="text"
                              value={formData.detailAddress}
                              onChange={(e) =>
                                setFormData({ ...formData, detailAddress: e.target.value })
                              }
                              className="w-full px-4 py-3 border border-gray-300 rounded-lg bg-white text-black focus:border-black focus:outline-none transition-all"
                              placeholder="상세주소를 입력하세요 (동/호수, 건물명 등)"
                            />
                          </div>
                        </>
                      )}

                      {/* 5단계: 주민번호, 비상연락처 (주소와 상세주소가 입력되면 나타남) */}
                      {formData.address?.trim() && formData.detailAddress?.trim() && (
                        <>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                              주민번호 <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="text"
                              value={formData.residentNumber ? (isResidentNumberFocused ? formatResidentNumber(formData.residentNumber) : formatResidentNumber(formData.residentNumber)) : ""}
                              onChange={(e) => {
                                const numbers = e.target.value.replace(/[^0-9]/g, '');
                                setFormData({ ...formData, residentNumber: numbers });
                                
                                // 실시간 검증
                                if (numbers && numbers.length > 0) {
                                  if (!isValidResidentNumberFormat(numbers)) {
                                    setResidentNumberError("000000-0000000 형식을 완성해주세요");
                                  } else {
                                    setResidentNumberError("");
                                  }
                                } else {
                                  setResidentNumberError("");
                                }
                              }}
                              onFocus={() => setIsResidentNumberFocused(true)}
                              onBlur={() => {
                                setIsResidentNumberFocused(false);
                                const numbers = formData.residentNumber.replace(/[^0-9]/g, '');
                                if (numbers && numbers.length > 0 && !isValidResidentNumberFormat(numbers)) {
                                  setResidentNumberError("000000-0000000 형식을 완성해주세요");
                                } else {
                                  setResidentNumberError("");
                                }
                              }}
                              maxLength={14}
                              className="w-full px-4 py-3 border border-gray-300 rounded-lg bg-white text-black focus:border-black focus:outline-none transition-all"
                              placeholder="000000-0000000"
                            />
                            {residentNumberError && (
                              <p className="text-red-500 text-xs mt-1">{residentNumberError}</p>
                            )}
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                              비상연락처 <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="text"
                              value={formData.emergencyContact ? formatPhoneNumber(formData.emergencyContact) : ""}
                              onChange={(e) => {
                                const numbers = e.target.value.replace(/[^0-9]/g, '');
                                setFormData({ ...formData, emergencyContact: numbers });
                                
                                // 실시간 검증
                                if (numbers && numbers.length > 0) {
                                  if (!isValidContactFormat(numbers)) {
                                    setEmergencyContactError("010-XXXX-XXXX 형식을 완성해주세요");
                                  } else {
                                    setEmergencyContactError("");
                                  }
                                } else {
                                  setEmergencyContactError("");
                                }
                              }}
                              onBlur={(e) => {
                                const numbers = e.target.value.replace(/[^0-9]/g, '');
                                if (numbers && numbers.length > 0 && !isValidContactFormat(numbers)) {
                                  setEmergencyContactError("010-XXXX-XXXX 형식을 완성해주세요");
                                } else {
                                  setEmergencyContactError("");
                                }
                              }}
                              className="w-full px-4 py-3 border border-gray-300 rounded-lg bg-white text-black focus:border-black focus:outline-none transition-all"
                              placeholder="010-0000-0000"
                              maxLength={13}
                            />
                            {emergencyContactError && (
                              <p className="text-red-500 text-xs mt-1">{emergencyContactError}</p>
                            )}
                          </div>

                          {/* 6단계: 등본, 통장사본 (주민번호와 비상연락처가 올바른 형식으로 입력되면 나타남) */}
                          {formData.residentNumber?.trim() && 
                           isValidResidentNumberFormat(formData.residentNumber) &&
                           formData.emergencyContact?.trim() && 
                           isValidContactFormat(formData.emergencyContact) && (
                            <>
                              <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">
                                  주민등록등본 <span className="text-red-500">*</span>
                                </label>
                                <div className="flex items-center gap-2">
                                  <input
                                    type="file"
                                    accept="image/*,.pdf"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (file) {
                                        setResidentCertificateFile(file);
                                        handleResidentCertificateUpload(file);
                                      }
                                    }}
                                    className="hidden"
                                    id="resident-certificate-upload"
                                    disabled={isUploadingResidentCertificate}
                                  />
                                  <label
                                    htmlFor="resident-certificate-upload"
                                    className={`w-full px-4 py-3 border border-gray-300 rounded-lg bg-white text-black cursor-pointer hover:bg-gray-50 transition-all flex items-center justify-center gap-2 ${
                                      isUploadingResidentCertificate ? "opacity-50 cursor-not-allowed" : ""
                                    }`}
                                  >
                                    {isUploadingResidentCertificate ? (
                                      <>
                                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-black"></div>
                                        업로드 중...
                                      </>
                                    ) : residentCertificateUrl ? (
                                      <>
                                        <CheckCircle className="w-4 h-4 text-green-600" />
                                        등본 업로드 완료
                                      </>
                                    ) : (
                                      <>
                                        <Upload className="w-4 h-4" />
                                        등본 업로드
                                      </>
                                    )}
                                  </label>
                                </div>
                              </div>

                              <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">
                                  통장사본 <span className="text-red-500">*</span>
                                </label>
                                <div className="flex items-center gap-2">
                                  <input
                                    type="file"
                                    accept="image/*,.pdf"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (file) {
                                        setBankStatementFile(file);
                                        handleBankStatementUpload(file);
                                      }
                                    }}
                                    className="hidden"
                                    id="bank-statement-upload"
                                    disabled={isUploadingBankStatement}
                                  />
                                  <label
                                    htmlFor="bank-statement-upload"
                                    className={`w-full px-4 py-3 border border-gray-300 rounded-lg bg-white text-black cursor-pointer hover:bg-gray-50 transition-all flex items-center justify-center gap-2 ${
                                      isUploadingBankStatement ? "opacity-50 cursor-not-allowed" : ""
                                    }`}
                                  >
                                    {isUploadingBankStatement ? (
                                      <>
                                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-black"></div>
                                        업로드 중...
                                      </>
                                    ) : bankStatementUrl ? (
                                      <>
                                        <CheckCircle className="w-4 h-4 text-green-600" />
                                        통장사본 업로드 완료
                                      </>
                                    ) : (
                                      <>
                                        <Upload className="w-4 h-4" />
                                        통장사본 업로드
                                      </>
                                    )}
                                  </label>
                                </div>
                              </div>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* 저장 버튼 (모든 필드가 정확한 형식으로 입력되고 등본과 통장사본이 업로드되면 나타남) */}
                  {formData.hireDate && 
                   formData.bank && 
                   formData.bankAccount?.trim() && 
                   formData.contact?.trim() && 
                   isValidContactFormat(formData.contact) &&
                   formData.address?.trim() && 
                   formData.detailAddress?.trim() && 
                   formData.residentNumber?.trim() && 
                   isValidResidentNumberFormat(formData.residentNumber) &&
                   formData.emergencyContact?.trim() && 
                   isValidContactFormat(formData.emergencyContact) &&
                   residentCertificateUrl &&
                   bankStatementUrl && (
                    <div className="mt-10">
                      <button
                        onClick={handleSaveBasicInfo}
                        disabled={isSaving}
                        className="w-full bg-black hover:bg-gray-800 text-white font-medium py-4 px-6 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
                      >
                        {isSaving ? (
                          <>
                            <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                            저장 중...
                          </>
                        ) : (
                          <>
                            다음 단계
                            <ArrowRight className="w-4 h-4" />
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {activeTab === "password" && (
                <div>
                  <div className="mx-auto space-y-6">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        현재 비밀번호
                      </label>
                      <input
                        type="password"
                        value={passwordData.currentPassword}
                        onChange={(e) =>
                          setPasswordData({ ...passwordData, currentPassword: e.target.value })
                        }
                        className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl bg-white text-black focus:border-blue-500 focus:ring-2 focus:ring-blue-200 transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        새 비밀번호
                      </label>
                      <input
                        type="password"
                        value={passwordData.newPassword}
                        onChange={(e) => {
                          setPasswordData({ ...passwordData, newPassword: e.target.value });
                          // 새 비밀번호 변경 시 확인 비밀번호와 일치하는지 검증
                          if (e.target.value && passwordData.confirmPassword) {
                            if (e.target.value !== passwordData.confirmPassword) {
                              setPasswordMatchError("비밀번호가 일치하지 않습니다.");
                            } else {
                              setPasswordMatchError("");
                            }
                          } else {
                            setPasswordMatchError("");
                          }
                        }}
                        className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl bg-white text-black focus:border-blue-500 focus:ring-2 focus:ring-blue-200 transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        새 비밀번호 확인
                      </label>
                      <input
                        type="password"
                        value={passwordData.confirmPassword}
                        onChange={(e) => {
                          setPasswordData({ ...passwordData, confirmPassword: e.target.value });
                          // 확인 비밀번호 변경 시 새 비밀번호와 일치하는지 검증
                          if (e.target.value && passwordData.newPassword) {
                            if (e.target.value !== passwordData.newPassword) {
                              setPasswordMatchError("비밀번호가 일치하지 않습니다.");
                            } else {
                              setPasswordMatchError("");
                            }
                          } else {
                            setPasswordMatchError("");
                          }
                        }}
                        onBlur={(e) => {
                          // 포커스가 벗어날 때 검증
                          if (e.target.value && passwordData.newPassword) {
                            if (e.target.value !== passwordData.newPassword) {
                              setPasswordMatchError("비밀번호가 일치하지 않습니다.");
                            } else {
                              setPasswordMatchError("");
                            }
                          }
                        }}
                        className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl bg-white text-black focus:border-blue-500 focus:ring-2 focus:ring-blue-200 transition-all"
                      />
                      {passwordMatchError && (
                        <p className="text-red-500 text-xs mt-1">{passwordMatchError}</p>
                      )}
                    </div>
                    {/* 모든 필드가 입력되고 비밀번호가 일치할 때만 버튼 표시 */}
                    {passwordData.currentPassword?.trim() && 
                     passwordData.newPassword?.trim() && 
                     passwordData.confirmPassword?.trim() &&
                     passwordData.newPassword === passwordData.confirmPassword && (
                      <div className="mt-10 flex gap-3">
                        <button
                          onClick={() => setActiveTab("avatar")}
                          className="flex-1 bg-white border border-gray-300 hover:border-gray-400 text-gray-700 font-medium py-4 px-6 rounded-lg transition-colors flex items-center justify-center gap-2"
                        >
                          <ChevronLeft className="w-4 h-4" />
                          이전
                        </button>
                        <button
                          onClick={handleChangePassword}
                          disabled={isSaving}
                          className="flex-1 bg-black hover:bg-gray-800 text-white font-medium py-4 px-6 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
                        >
                          {isSaving ? (
                            <>
                              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                              변경 중...
                            </>
                          ) : (
                            <>
                              저장
                              <ChevronRight className="w-4 h-4" />
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === "avatar" && (
                <div>
                  <div className="max-w-md mx-auto space-y-6">
                    <div className="flex flex-col items-center">
                      <div className="relative mb-6">
                        {avatarPreview ? (
                          <img
                            src={avatarPreview}
                            alt="프로필 이미지 미리보기"
                            className="w-32 h-32 rounded-full object-cover border-4 border-gray-200"
                          />
                        ) : avatarUrl ? (
                          <img
                            src={avatarUrl}
                            alt="프로필 이미지"
                            className="w-32 h-32 rounded-full object-cover border-4 border-gray-200"
                          />
                        ) : (
                          <div className="w-32 h-32 rounded-full bg-gray-200 flex items-center justify-center border-4 border-gray-200">
                            <ImageIcon className="w-12 h-12 text-gray-400" />
                          </div>
                        )}
                      </div>
                      
                      <label className="cursor-pointer mb-3">
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/gif,image/webp"
                          onChange={handleAvatarFileSelect}
                          className="hidden"
                          disabled={isUploadingAvatar}
                        />
                        <div className={`px-6 py-3 bg-white border border-gray-300 hover:border-gray-400 text-gray-700 font-medium rounded-lg transition-colors flex items-center justify-center gap-2 ${isUploadingAvatar ? 'opacity-50 cursor-not-allowed' : ''}`}>
                          {isUploadingAvatar ? (
                            <>
                              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-gray-700"></div>
                              업로드 중...
                            </>
                          ) : (
                            <>
                              <Upload className="w-4 h-4" />
                              이미지 선택
                            </>
                          )}
                        </div>
                      </label>
                      
                      <p className="text-xs text-gray-500 mt-2 text-center">
                        JPEG, PNG, GIF, WebP 형식만 가능합니다. (최대 5MB)
                      </p>
                    </div>
                    
                    {/* 버튼은 이미지가 업로드된 후에만 표시 */}
                    {avatarUrl && !isUploadingAvatar && (
                      <div className="mt-10 flex gap-3">
                        <button
                          onClick={() => setActiveTab("basic")}
                          className="flex-1 bg-white border border-gray-300 hover:border-gray-400 text-gray-700 font-medium py-4 px-6 rounded-lg transition-colors flex items-center justify-center gap-2"
                        >
                          <ChevronLeft className="w-4 h-4" />
                          이전
                        </button>
                        <button
                          onClick={() => handleSetAvatar()}
                          disabled={!avatarUrl || isUploadingAvatar}
                          className="flex-1 bg-black hover:bg-gray-800 text-white font-medium py-4 px-6 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
                        >
                          다음 단계
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === "program" && (
                <div className="text-center py-8">
                  <div className="mb-10">
                    <button
                      onClick={handleDownloadProgram}
                      className="w-20 h-20 bg-gray-100 hover:bg-gray-200 rounded-full flex items-center justify-center mx-auto mb-6 transition-colors cursor-pointer"
                    >
                      <Download className={`w-10 h-10 ${isProgramDownloaded ? 'text-black' : 'text-gray-400'}`} />
                    </button>
                    <p className="text-gray-500">
                      {isProgramDownloaded 
                        ? "프로그램 다운로드가 완료되었습니다." 
                        : "위 아이콘을 클릭하여 프로그램을 다운로드해주세요"}
                    </p>
                  </div>
                  <div className="flex gap-3">
                    <button
                      onClick={() => setActiveTab("password")}
                      className="flex-1 bg-white border border-gray-300 hover:border-gray-400 text-gray-700 font-medium py-4 px-6 rounded-lg transition-colors flex items-center justify-center gap-2"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      이전
                    </button>
                    <button
                      onClick={handleCompleteOnboarding}
                      disabled={!isProgramDownloaded}
                      className="flex-1 bg-black hover:bg-gray-800 text-white font-medium py-4 px-6 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
                    >
                      <CheckCircle className="w-4 h-4" />
                      온보딩 완료하기
                    </button>
                  </div>
                </div>
              )}

            </div>
          </div>
          </div>
        </div>
      </ThemeWrapper>
    </>
  );
}
