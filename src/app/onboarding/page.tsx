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
import { CheckCircle, Download, Bell, Lock, User, Search, FileText } from "lucide-react";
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
  const [activeTab, setActiveTab] = useState<"basic" | "password" | "program" | "notification">("basic");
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

  useEffect(() => {
    if (user) {
      loadOnboardingStatus();
      loadProfileData();
    }
  }, [user]);

  const loadOnboardingStatus = async () => {
    if (!user) return;

    try {
      const status = await checkOnboardingStatus(user.id);
      setOnboardingStatus(status);

      // 완료되지 않은 단계 확인
      if (status) {
        if (!status.basic_info) {
          setActiveTab("basic");
        } else if (!status.password_changed) {
          setActiveTab("password");
        } else if (!status.program_downloaded) {
          setActiveTab("program");
        } else if (!status.notification_received) {
          setActiveTab("notification");
        } else {
          // 모든 단계 완료
          router.push("/");
        }
      }
    } catch (error) {
      logger.error("온보딩 상태 로드 오류:", error);
    } finally {
      setIsChecking(false);
    }
  };

  const loadProfileData = async () => {
    if (!user) return;

    try {
      const { data: profileData, error } = await supabase
        .from("user_profiles")
        .select("*")
        .eq("user_id", user.id)
        .single();

      if (error && error.code !== "PGRST116") {
        logger.error("프로필 데이터 로드 오류:", error);
        return;
      }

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
      }
    } catch (error) {
      logger.error("프로필 데이터 로드 중 예외 발생:", error);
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
        setActiveTab("password");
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
      
      // 프로그램 다운로드 단계로 이동
      setActiveTab("program");
    } catch (error) {
      logger.error("비밀번호 변경 중 예외 발생:", error);
      alert("비밀번호 변경 중 오류가 발생했습니다.");
    } finally {
      setIsSaving(false);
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
    if (!onboardingStatus.program_downloaded) return 3;
    if (!onboardingStatus.notification_received) return 4;
    return 5;
  };

  const currentStep = getCurrentStep();
  const totalSteps = 4;

  const steps = [
    { id: 1, title: "기본정보 수정", icon: User, completed: onboardingStatus?.basic_info || false },
    { id: 2, title: "비밀번호 변경", icon: Lock, completed: onboardingStatus?.password_changed || false },
    { id: 3, title: "프로그램 다운로드", icon: Download, completed: onboardingStatus?.program_downloaded || false },
    { id: 4, title: "알람 수신", icon: Bell, completed: onboardingStatus?.notification_received || false },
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
                const isAccessible = step.id === 1 || steps[step.id - 2].completed;

                return (
                  <div key={step.id} className="flex items-center">
                    <div className="flex flex-col items-center">
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
                          isCompleted
                            ? "bg-black text-white"
                            : isActive
                            ? "bg-black text-white"
                            : "bg-gray-200 text-gray-400"
                        }`}
                      >
                        {isCompleted ? (
                          <CheckCircle className="w-5 h-5" />
                        ) : (
                          <Icon className="w-5 h-5" />
                        )}
                      </div>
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
                {activeTab === "program" && "프로그램 다운로드"}
                {activeTab === "notification" && "알람 수신"}
              </h1>
              <p className="text-gray-500 text-base">
                {activeTab === "basic" && "필수 정보를 입력해주세요"}
                {activeTab === "password" && "보안을 위해 비밀번호를 변경해주세요"}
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
                      className="w-full bg-black hover:bg-gray-800 text-white font-semibold py-4 px-8 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2"
                    >
                      {isSaving ? (
                        <>
                          <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                          저장 중...
                        </>
                      ) : (
                        "저장하고 다음 단계로"
                      )}
                    </button>
                  </div>
                </div>
              )}

              {activeTab === "password" && (
                <div>
                  <div className="max-w-md mx-auto space-y-6">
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
                    <div className="mt-10">
                      <button
                        onClick={handleChangePassword}
                        disabled={isSaving}
                        className="w-full bg-black hover:bg-gray-800 text-white font-semibold py-4 px-8 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                      >
                        {isSaving ? (
                          <span className="flex items-center justify-center gap-2">
                            <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                            변경 중...
                          </span>
                        ) : (
                          "비밀번호 변경하고 다음 단계로"
                        )}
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
                  <button
                    onClick={handleDownloadProgram}
                    className="w-full bg-black hover:bg-gray-800 text-white font-semibold py-4 px-8 rounded-lg transition-all flex items-center justify-center gap-2"
                  >
                    <Download className="w-5 h-5" />
                    프로그램 다운로드하고 다음 단계로
                  </button>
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
                  <button
                    onClick={handleReceiveNotification}
                    className="w-full bg-black hover:bg-gray-800 text-white font-semibold py-4 px-8 rounded-lg transition-all"
                  >
                    알람 수신하고 완료하기
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </ThemeWrapper>
  );
}
