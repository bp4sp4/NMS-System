"use client";

import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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
  const [activeTab, setActiveTab] = useState<"basic" | "password" | "avatar" | "program" | "notification">("basic");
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
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [selectedAvatarFile, setSelectedAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);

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
        script.src = '//t1.daumcdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';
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

  // 입력값 초기화 함수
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

  useEffect(() => {
    if (user) {
      // 페이지 진입 시 입력값 초기화
      resetFormData();
      loadOnboardingStatus();
    }
  }, [user]);

  const loadOnboardingStatus = async () => {
    if (!user) return;

    try {
      const status = await checkOnboardingStatus(user.id);
      setOnboardingStatus(status);

      // 초기 로드 시에만 완료되지 않은 단계로 이동
      // (저장 후에는 각 핸들러에서 직접 탭을 변경하므로 여기서는 변경하지 않음)
      // 단, 상태가 없거나 첫 로드인 경우에만 단계 설정
      if (!onboardingStatus) {
        if (status) {
          if (!status.basic_info) {
            setActiveTab("basic");
          } else if (!status.password_changed) {
            setActiveTab("password");
          } else if (status.avatar_set !== undefined && !status.avatar_set) {
            setActiveTab("avatar");
          } else if (!status.program_downloaded) {
            setActiveTab("program");
          } else if (!status.notification_received) {
            setActiveTab("notification");
          } else {
            // 모든 단계 완료 - 1단계로 시작 (수정 가능하도록)
            setActiveTab("basic");
          }
        } else {
          // 상태가 없으면 1단계부터 시작
          setActiveTab("basic");
        }
      }
    } catch (error) {
      logger.error("온보딩 상태 로드 오류:", error);
    } finally {
      setIsChecking(false);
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
        await completeOnboardingStep(user.id, "basic_info");
        await loadOnboardingStatus();
        alert("기본정보가 저장되었습니다.");
        // 비밀번호 변경 단계로 이동
        setActiveTab("password");
        // 입력값 초기화
        resetFormData();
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

      await completeOnboardingStep(user.id, "password_changed");
      await loadOnboardingStatus();
      alert("비밀번호가 변경되었습니다.");
      setPasswordData({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
      });
      
      // 아바타 설정 단계로 이동
      setActiveTab("avatar");
    } catch (error) {
      logger.error("비밀번호 변경 중 예외 발생:", error);
      alert("비밀번호 변경 중 오류가 발생했습니다.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleAvatarFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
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
  };

  const handleAvatarUpload = async () => {
    if (!selectedAvatarFile || !user) {
      alert("이미지를 선택해주세요.");
      return;
    }

    setIsUploadingAvatar(true);

    try {
      const fileExt = selectedAvatarFile.name.split(".").pop();
      const fileName = `${user.id}-${Date.now()}.${fileExt}`;

      let normalizedMimeType = selectedAvatarFile.type;
      if (selectedAvatarFile.type === "image/jpg") {
        normalizedMimeType = "image/jpeg";
      }

      const arrayBuffer = await selectedAvatarFile.arrayBuffer();
      const fileToUpload = new Blob([arrayBuffer], {
        type: normalizedMimeType,
      });

      const { data, error } = await supabase.storage
        .from("avatars")
        .upload(fileName, fileToUpload, {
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

      setAvatarUrl(`${publicUrl}?t=${Date.now()}`);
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
      await completeOnboardingStep(user.id, "avatar_set");
      await loadOnboardingStatus();
      
      // 프로그램 다운로드 단계로 이동
      setActiveTab("program");
    } catch (error) {
      logger.error("아바타 설정 완료 처리 중 예외 발생:", error);
    }
  };

  const handleDownloadProgram = async () => {
    if (!user) return;

    try {
      // 프로그램 다운로드 링크
      const downloadUrl = "/downloads/nms-program.exe";
      
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = "nms-program.exe";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      await completeOnboardingStep(user.id, "program_downloaded");
      await loadOnboardingStatus();
      
      // 알람 단계로 이동
      setActiveTab("notification");
    } catch (error) {
      logger.error("프로그램 다운로드 처리 중 예외 발생:", error);
    }
  };

  const handleReceiveNotification = async () => {
    if (!user) return;

    try {
      await completeOnboardingStep(user.id, "notification_received");
      await loadOnboardingStatus();
      
      // 모든 단계 완료 시 메인 페이지로 이동
      const status = await checkOnboardingStatus(user.id);
      if (status && status.completed) {
        alert("온보딩이 완료되었습니다!");
        router.push("/");
      }
    } catch (error) {
      logger.error("알람 수신 처리 중 예외 발생:", error);
    }
  };

  if (isChecking || isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  // 온보딩 단계 정보
  const getCurrentStep = () => {
    if (!onboardingStatus) return 1;
    if (!onboardingStatus.basic_info) return 1;
    if (!onboardingStatus.password_changed) return 2;
    // avatar_set 컬럼이 없을 수 있으므로 undefined 체크
    if (onboardingStatus.avatar_set !== undefined && !onboardingStatus.avatar_set) return 3;
    if (!onboardingStatus.program_downloaded) return onboardingStatus.avatar_set === undefined ? 3 : 4;
    if (!onboardingStatus.notification_received) return onboardingStatus.avatar_set === undefined ? 4 : 5;
    return onboardingStatus.avatar_set === undefined ? 5 : 6;
  };

  const currentStep = getCurrentStep();
  const totalSteps = 5;

  const steps = [
    { id: 1, title: "기본정보 수정", icon: User, completed: onboardingStatus?.basic_info || false },
    { id: 2, title: "비밀번호 변경", icon: Lock, completed: onboardingStatus?.password_changed || false },
    { id: 3, title: "프로필 이미지", icon: ImageIcon, completed: onboardingStatus?.avatar_set !== undefined ? onboardingStatus.avatar_set : false },
    { id: 4, title: "프로그램 다운로드", icon: Download, completed: onboardingStatus?.program_downloaded || false },
    { id: 5, title: "알람 수신", icon: Bell, completed: onboardingStatus?.notification_received || false },
  ];

  return (
    <ThemeWrapper>
      <div className="min-h-screen bg-white">
        <div className="max-w-2xl mx-auto px-6 py-16">
          {/* 온보딩 진행 단계 표시 */}
          <div className="mb-16">
            <div className="flex items-center justify-center gap-2 mb-8">
              {steps.map((step, index) => {
                const Icon = step.icon;
                const isActive = currentStep === step.id;
                const isCompleted = step.completed;
                // avatar_set 단계는 컬럼이 없을 수 있으므로 항상 접근 가능하도록 처리
                const isAccessible = step.id === 1 || 
                  (step.id === 3 && onboardingStatus?.avatar_set === undefined) || 
                  steps[step.id - 2].completed;

                return (
                  <div key={step.id} className="flex items-center">
                    <div className="flex flex-col items-center">
                      <button
                        onClick={() => {
                          if (isAccessible || isCompleted) {
                            if (step.id === 1) setActiveTab("basic");
                            else if (step.id === 2) setActiveTab("password");
                            else if (step.id === 3) setActiveTab("avatar");
                            else if (step.id === 4) setActiveTab("program");
                            else if (step.id === 5) setActiveTab("notification");
                          }
                        }}
                        disabled={!isAccessible && !isCompleted}
                        className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
                          isCompleted
                            ? "bg-black text-white cursor-pointer hover:bg-gray-800"
                            : isActive
                            ? "bg-black text-white"
                            : isAccessible
                            ? "bg-gray-200 text-gray-400 cursor-pointer hover:bg-gray-300"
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
                          isActive || isCompleted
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
                          step.completed ? "bg-black" : "bg-gray-200"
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
            <div className="mb-10">
              <h1 className="text-2xl font-bold text-black mb-3">
                {activeTab === "basic" && "기본정보 입력"}
                {activeTab === "password" && "비밀번호 변경"}
                {activeTab === "avatar" && "프로필 이미지 설정"}
                {activeTab === "program" && "프로그램 다운로드"}
                {activeTab === "notification" && "알람 수신"}
              </h1>
              <p className="text-gray-500 text-base">
                {activeTab === "basic" && "필수 정보를 입력해주세요"}
                {activeTab === "password" && "보안을 위해 비밀번호를 변경해주세요"}
                {activeTab === "avatar" && "프로필에 사용할 이미지를 업로드해주세요"}
                {activeTab === "program" && "NMS 프로그램을 다운로드해주세요"}
                {activeTab === "notification" && "알람을 수신하여 최신 소식을 받아보세요"}
              </p>
            </div>

            {/* 컨텐츠 */}
            <div>
              {activeTab === "basic" && (
                <div>
                  <div className="space-y-6">
                    <div className="grid grid-cols-2 gap-6">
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

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          계좌번호 <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={formData.bankAccount}
                          onChange={(e) =>
                            setFormData({ ...formData, bankAccount: e.target.value })
                          }
                          className="w-full px-4 py-3 border border-gray-300 rounded-lg bg-white text-black focus:border-black focus:outline-none transition-all"
                          placeholder="계좌번호를 입력하세요"
                        />
                      </div>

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
                          }}
                          className="w-full px-4 py-3 border border-gray-300 rounded-lg bg-white text-black focus:border-black focus:outline-none transition-all"
                          placeholder="010-0000-0000"
                          maxLength={13}
                        />
                      </div>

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
                          }}
                          onFocus={() => setIsResidentNumberFocused(true)}
                          onBlur={() => setIsResidentNumberFocused(false)}
                          maxLength={14}
                          className="w-full px-4 py-3 border border-gray-300 rounded-lg bg-white text-black focus:border-black focus:outline-none transition-all"
                          placeholder="000000-0000000"
                        />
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
                          }}
                          className="w-full px-4 py-3 border border-gray-300 rounded-lg bg-white text-black focus:border-black focus:outline-none transition-all"
                          placeholder="010-0000-0000"
                          maxLength={13}
                        />
                      </div>
                    </div>
                  </div>

                  {/* 저장 버튼 */}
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
                        onChange={(e) =>
                          setPasswordData({ ...passwordData, newPassword: e.target.value })
                        }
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
                        onChange={(e) =>
                          setPasswordData({ ...passwordData, confirmPassword: e.target.value })
                        }
                        className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl bg-white text-black focus:border-blue-500 focus:ring-2 focus:ring-blue-200 transition-all"
                      />
                    </div>
                    <div className="mt-10 flex gap-3">
                      <button
                        onClick={() => setActiveTab("basic")}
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
                        <div className="px-6 py-3 bg-white border border-gray-300 hover:border-gray-400 text-gray-700 font-medium rounded-lg transition-colors flex items-center justify-center gap-2">
                          <Upload className="w-4 h-4" />
                          이미지 선택
                        </div>
                      </label>
                      
                      {selectedAvatarFile && (
                        <button
                          onClick={handleAvatarUpload}
                          disabled={isUploadingAvatar}
                          className="px-6 py-3 bg-black hover:bg-gray-800 text-white font-medium rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 mb-3"
                        >
                          {isUploadingAvatar ? (
                            <>
                              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                              업로드 중...
                            </>
                          ) : (
                            <>
                              <Upload className="w-4 h-4" />
                              업로드
                            </>
                          )}
                        </button>
                      )}
                      
                      <p className="text-xs text-gray-500 mt-2 text-center">
                        JPEG, PNG, GIF, WebP 형식만 가능합니다. (최대 5MB)
                      </p>
                    </div>
                    
                    <div className="mt-10 flex gap-3">
                      <button
                        onClick={() => setActiveTab("password")}
                        className="flex-1 bg-white border border-gray-300 hover:border-gray-400 text-gray-700 font-medium py-4 px-6 rounded-lg transition-colors flex items-center justify-center gap-2"
                      >
                        <ChevronLeft className="w-4 h-4" />
                        이전
                      </button>
                      <button
                        onClick={handleSetAvatar}
                        disabled={!avatarUrl || isUploadingAvatar}
                        className="flex-1 bg-black hover:bg-gray-800 text-white font-medium py-4 px-6 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
                      >
                        다음 단계
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "program" && (
                <div className="text-center py-8">
                  <div className="mb-10">
                    <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-6">
                      <Download className="w-10 h-10 text-black" />
                    </div>
                    <p className="text-gray-500">
                      업무에 필요한 프로그램을 다운로드해주세요
                    </p>
                  </div>
                  <div className="flex gap-3">
                    <button
                      onClick={() => setActiveTab("avatar")}
                      className="flex-1 bg-white border border-gray-300 hover:border-gray-400 text-gray-700 font-medium py-4 px-6 rounded-lg transition-colors flex items-center justify-center gap-2"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      이전
                    </button>
                    <button
                      onClick={handleDownloadProgram}
                      className="flex-1 bg-black hover:bg-gray-800 text-white font-medium py-4 px-6 rounded-lg transition-colors flex items-center justify-center gap-2"
                    >
                      <Download className="w-4 h-4" />
                      프로그램 다운로드하고 다음 단계로
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {activeTab === "notification" && (
                <div className="text-center py-8">
                  <div className="mb-10">
                    <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-6">
                      <Bell className="w-10 h-10 text-black" />
                    </div>
                    <p className="text-gray-500">
                      최신 소식과 중요한 알림을 받아보세요
                    </p>
                  </div>
                  <div className="flex gap-3">
                    <button
                      onClick={() => setActiveTab("program")}
                      className="flex-1 bg-white border border-gray-300 hover:border-gray-400 text-gray-700 font-medium py-4 px-6 rounded-lg transition-colors flex items-center justify-center gap-2"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      이전
                    </button>
                    <button
                      onClick={handleReceiveNotification}
                      className="flex-1 bg-black hover:bg-gray-800 text-white font-medium py-4 px-6 rounded-lg transition-colors flex items-center justify-center gap-2"
                    >
                      <Bell className="w-4 h-4" />
                      알람 수신하고 완료하기
                      <CheckCircle className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </ThemeWrapper>
  );
}
