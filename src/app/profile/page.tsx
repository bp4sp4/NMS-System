"use client";

import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import { useEffect, useState, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { logger } from "@/lib/logger";
import Header from "@/components/Navigation";
import { Upload, Save, Lock, User, MessageSquare, Search } from "lucide-react";
import { ThemeWrapper } from "@/components/ThemeWrapper";

interface ProfileFormData {
  name: string;
  branch: string;
  team: string;
  hireDate: string;
  bank: string;
  bankAccount: string;
  contact: string;
  address: string;
  detailAddress: string;
  residentNumber: string;
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export default function ProfilePage() {
  const { user, isLoading, updateUser } = useAuth();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [formData, setFormData] = useState<ProfileFormData>({
    name: "",
    branch: "",
    team: "",
    hireDate: "",
    bank: "",
    bankAccount: "",
    contact: "",
    address: "",
    detailAddress: "",
    residentNumber: "",
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });

  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [imageLoadError, setImageLoadError] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });
  const [activeTab, setActiveTab] = useState("basic");
  const [isSearchingAddress, setIsSearchingAddress] = useState(false);
  const [addressResults, setAddressResults] = useState<any[]>([]);
  const [showAddressResults, setShowAddressResults] = useState(false);
  const [availableBranches, setAvailableBranches] = useState<string[]>([]);
  const [availableTeams, setAvailableTeams] = useState<string[]>([]);
  const [isResidentNumberFocused, setIsResidentNumberFocused] = useState(false);

  // 주민번호 포맷팅 함수
  const formatResidentNumber = (value: string) => {
    // 숫자만 추출
    const numbers = value.replace(/[^0-9]/g, '');
    
    // 6자리까지는 그대로, 7자리부터는 하이픈 추가
    if (numbers.length <= 6) {
      return numbers;
    } else {
      return numbers.slice(0, 6) + '-' + numbers.slice(6, 13);
    }
  };

  // 주민번호 마스킹 함수 (앞 6자리만 표시, 나머지는 ***)
  const maskResidentNumber = (value: string) => {
    if (!value) return '';
    
    // 이미 마스킹되어 있는지 확인 (*******가 포함되어 있으면 이미 마스킹된 것)
    if (value.includes('*******')) {
      return value; // 이미 마스킹되어 있으면 그대로 반환
    }
    
    // 하이픈 제거하고 숫자만 추출
    const numbers = value.replace(/[^0-9]/g, '');
    
    if (numbers.length <= 6) {
      return numbers;
    } else {
      // 앞 6자리 + 하이픈 + 나머지 7자리는 별표 처리
      return numbers.slice(0, 6) + '-*******';
    }
  };

  // 주민번호 표시용 함수 (포커스 상태에 따라 마스킹 또는 실제 값 표시)
  const displayResidentNumber = (value: string, isFocused: boolean) => {
    if (!value) return '';
    
    // 이미 마스킹되어 있는 경우 (DB에서 가져온 마스킹된 값)
    if (value.includes('*******')) {
      // 포커스가 있어도 마스킹된 값은 그대로 표시 (실제 값은 DB에 없음)
      return value;
    }
    
    // 포커스가 있으면 실제 값 표시 (입력 중)
    if (isFocused) {
      // 입력 중일 때는 포맷팅된 값 표시
      const numbers = value.replace(/[^0-9]/g, '');
      if (numbers.length <= 6) {
        return numbers;
      } else {
        return numbers.slice(0, 6) + '-' + numbers.slice(6, 13);
      }
    }
    
    // 포커스가 없으면 마스킹된 값 표시
    return maskResidentNumber(value);
  };

  // 전화번호 포맷팅 함수
  const formatPhoneNumber = (value: string) => {
    // 숫자만 추출
    const numbers = value.replace(/[^0-9]/g, '');
    
    // 010으로 시작하는 경우
    if (numbers.startsWith('010')) {
      if (numbers.length <= 3) {
        return numbers;
      } else if (numbers.length <= 7) {
        return numbers.slice(0, 3) + '-' + numbers.slice(3);
      } else {
        return numbers.slice(0, 3) + '-' + numbers.slice(3, 7) + '-' + numbers.slice(7, 11);
      }
    } else {
      // 다른 번호의 경우 (예: 02, 031 등)
      if (numbers.length <= 2) {
        return numbers;
      } else if (numbers.length <= 6) {
        return numbers.slice(0, 2) + '-' + numbers.slice(2);
      } else {
        return numbers.slice(0, 2) + '-' + numbers.slice(2, 6) + '-' + numbers.slice(6, 10);
      }
    }
  };

  // 지점과 팀 데이터 가져오기
  const fetchBranchAndTeamData = async () => {
    try {
      // 지점 데이터 가져오기
      const { data: branchData, error: branchError } = await supabase
        .from("users")
        .select("branch")
        .not("branch", "is", null)
        .neq("branch", "");

      if (branchError) {
        logger.error("지점 데이터 조회 오류:", branchError);
      } else {
        const uniqueBranches = [...new Set(branchData?.map(item => item.branch).filter(Boolean))];
        setAvailableBranches(uniqueBranches.sort());
      }

      // 팀 데이터 가져오기
      const { data: teamData, error: teamError } = await supabase
        .from("users")
        .select("team")
        .not("team", "is", null)
        .neq("team", "");

      if (teamError) {
        logger.error("팀 데이터 조회 오류:", teamError);
      } else {
        const uniqueTeams = [...new Set(teamData?.map(item => item.team).filter(Boolean))];
        // IT팀 제외
        const filteredTeams = uniqueTeams.filter(team => team !== "IT팀");
        setAvailableTeams(filteredTeams.sort());
      }
    } catch (error) {
      logger.error("지점/팀 데이터 조회 오류:", error);
    }
  };

  // 주소 검색 함수
  const searchAddress = async (keyword: string) => {
    setIsSearchingAddress(true);
    try {
      // 다음 우편번호 서비스 스크립트가 이미 로드되었는지 확인
      if (typeof window !== 'undefined' && (window as any).daum && (window as any).daum.Postcode) {
        // 이미 로드된 경우 바로 실행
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
        // 스크립트가 로드되지 않은 경우 로드 후 실행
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
    if (isLoading) {
      return;
    }

    if (!user) {
      router.push("/auth/login");
      return;
    }
    
    // 교육원 담당자는 프로필 접근 불가 - 교육원 요청 페이지로 리다이렉트
    const checkInstitutionManager = async () => {
      try {
        const { data: userData } = await supabase
          .from("users")
          .select("is_institution_manager")
          .eq("id", user.id)
          .single();
        
        if (userData?.is_institution_manager) {
          router.replace("/institution-requests");
          return;
        }
      } catch (error) {
        logger.error("교육원 담당자 확인 오류:", error);
      }
    };
    
    checkInstitutionManager();
    
    // 원수사 지점 사용자는 프로필 접근 불가 - 매출등록 페이지로 리다이렉트
    if (user.branch === "원수사") {
      router.replace("/sales");
      return;
    }
    // 한평생교육지점 사용자는 프로필 접근 불가 - 학생관리 페이지로 리다이렉트
    if (user.branch === "한평생교육지점") {
      router.replace("/crm");
      return;
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    if (user) {
      const fetchProfileData = async () => {
        try {
          logger.log("Fetching data for user:", user.id);

          const { data: userData, error: userError } = await supabase
            .from("users")
            .select("*")
            .eq("id", user.id)
            .single();

          logger.log("User data:", userData, "User error:", userError);

          const { data: initialProfileData, error: profileError } =
            await supabase
              .from("user_profiles")
              .select("*")
              .eq("user_id", user.id)
              .single();

          let profileData = initialProfileData;

          logger.log(
            "Profile data:",
            profileData,
            "Profile error:",
            profileError
          );

          // user_profiles에 레코드가 없는 경우 생성 (profileError가 있으면 프로필이 없는 것)
          if (
            !profileData &&
            profileError &&
            profileError.code === "PGRST116"
          ) {
            logger.log("Creating new user profile...");
            const { data: newProfile, error: insertError } = await supabase
              .from("user_profiles")
              .insert({
                user_id: user.id,
              })
              .select()
              .single();

            if (!insertError) {
              profileData = newProfile;
              logger.log("User profile created successfully:", newProfile);
            } else {
              // 중복 키 오류인 경우 다시 조회 시도
              if (insertError.code === "23505") {
                logger.log(
                  "Profile already exists, fetching existing profile..."
                );
                const { data: existingProfile, error: fetchError } =
                  await supabase
                    .from("user_profiles")
                    .select("*")
                    .eq("user_id", user.id)
                    .single();

                if (!fetchError && existingProfile) {
                  profileData = existingProfile;
                  logger.log("Retrieved existing profile:", existingProfile);
                } else {
                  logger.error("Error fetching existing profile:", fetchError);
                }
              } else {
                logger.error("Error creating user profile:", insertError);
                logger.error("Insert error details:", {
                  message: insertError.message,
                  details: insertError.details,
                  hint: insertError.hint,
                  code: insertError.code,
                });
              }
            }
          } else if (profileData) {
            logger.log("User profile already exists:", profileData);
          } else if (profileData && userError) {
            // profileData는 있는데 userError가 있는 경우
            logger.error("Error fetching user data:", userError);
            // profileData는 그대로 사용
          } else if (!profileData && userError) {
            // profileData도 없고 userError도 있는 경우
            logger.error("Error fetching user and profile data:", userError);
            // profileData는 null로 유지
          }

          // userData가 있으면 설정, 없으면 기본값 사용
          setFormData((prevData) => ({
            ...prevData,
            name: userData?.name || "",
            branch: userData?.branch || "",
            team: userData?.team || "",
            hireDate: profileData?.hire_date || prevData.hireDate,
            bank: profileData?.bank || prevData.bank,
            bankAccount: profileData?.bank_account || prevData.bankAccount,
            contact: profileData?.contact || prevData.contact,
            address: profileData?.address || prevData.address,
            detailAddress: profileData?.detail_address || prevData.detailAddress,
            residentNumber:
              profileData?.resident_number || prevData.residentNumber,
            currentPassword: "",
            newPassword: "",
            confirmPassword: "",
          }));

          if (profileData?.avatar) {
            // Supabase Storage URL에 캐시 파괴자를 추가하여 새로고침 시 이미지 업데이트 보장
            setAvatarUrl(`${profileData.avatar}?t=${Date.now()}`);
          } else {
            setAvatarUrl(null); // avatar가 없으면 null로 설정
          }
        } catch (error) {
          logger.error("Profile fetch error:", error);
          setMessage({
            type: "error",
            text: "프로필 정보를 불러오는 데 실패했습니다.",
          });
        }
      };

      fetchProfileData();
      fetchBranchAndTeamData();
    }
  }, [user]);

  const handleAvatarUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file || !user) return;

    if (file.size > 5 * 1024 * 1024) {
      setMessage({ type: "error", text: "파일 크기는 5MB 이하여야 합니다." });
      return;
    }

    const allowedTypes = ["image/jpeg", "image/png", "image/gif", "image/webp"];

    // MIME 타입 정규화 (image/jpg -> image/jpeg)
    let normalizedMimeType = file.type;
    if (file.type === "image/jpg") {
      normalizedMimeType = "image/jpeg";
    }

    if (!allowedTypes.includes(normalizedMimeType)) {
      setMessage({
        type: "error",
        text: `지원하지 않는 파일 형식입니다. JPEG, PNG, GIF, WebP만 업로드 가능합니다. (현재: ${file.type})`,
      });
      return;
    }

    setIsUploading(true);
    setMessage({ type: "", text: "" });

    try {
      const fileExt = file.name.split(".").pop();
      const fileName = `${user.id}-${Date.now()}.${fileExt}`;

      logger.log("업로드할 파일 정보:", {
        fileName,
        fileType: file.type,
        normalizedMimeType,
        fileSize: file.size,
      });

      // 모든 파일을 Blob으로 변환하여 MIME 타입을 확실히 설정
      logger.log(
        `원본 파일 타입: ${file.type}, 정규화된 타입: ${normalizedMimeType}`
      );
      const arrayBuffer = await file.arrayBuffer();
      const fileToUpload = new Blob([arrayBuffer], {
        type: normalizedMimeType,
      });

      logger.log(`변환된 Blob 타입: ${fileToUpload.type}`);

      // 인증 상태 확인
      logger.log("사용자 ID:", user?.id);

      if (!user) {
        throw new Error("로그인 세션이 없습니다. 다시 로그인해주세요.");
      }

      // Supabase Storage API를 직접 사용하여 업로드
      const { data, error } = await supabase.storage
        .from("avatars")
        .upload(fileName, fileToUpload, {
          contentType: normalizedMimeType, // MIME 타입 명시
          cacheControl: "3600",
          upsert: true, // 같은 파일명이 있어도 덮어쓰기
        });

      if (error) {
        logger.error("Storage 업로드 오류:", error);
        throw new Error(`파일 업로드 실패: ${error.message}`);
      }

      logger.log("Storage 업로드 성공:", data);

      // 공개 URL 가져오기
      const {
        data: { publicUrl },
      } = supabase.storage.from("avatars").getPublicUrl(fileName);

      // 데이터베이스에 아바타 URL 업데이트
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
        logger.error("Update error details:", {
          message: updateError.message,
          details: updateError.details,
          hint: updateError.hint,
          code: updateError.code,
        });
        throw new Error(`프로필 업데이트 실패: ${updateError.message}`);
      }

      // 캐시 파괴자를 추가하여 URL 변경 시 강제 새로고침
      const avatarUrlWithCacheBuster = `${publicUrl}?t=${Date.now()}`;
      setAvatarUrl(avatarUrlWithCacheBuster);
      setImageLoadError(false); // 이미지 로드 성공 시 에러 상태 리셋

      setMessage({ type: "success", text: "프로필 사진이 업로드되었습니다." });

      setTimeout(() => {
        setMessage({ type: "", text: "" });
      }, 3000);
    } catch (error) {
      logger.error("Avatar upload error:", error);
      const errorMessage =
        error instanceof Error
          ? error.message
          : "프로필 사진 업로드에 실패했습니다.";
      setMessage({ type: "error", text: errorMessage });
    } finally {
      setIsUploading(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!user) return;

    setIsSaving(true);
    try {
      // 현재 인증 상태 확인
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();
      logger.log("Current session:", session);
      logger.log("Session error:", sessionError);
      logger.log("User ID:", user.id);

      const { error: userError } = await supabase
        .from("users")
        .update({
          name: formData.name,
          branch: formData.branch,
          team: formData.team,
        })
        .eq("id", user.id);

      if (userError) {
        logger.error("User update error:", userError);
        throw userError;
      }

      // 주민번호 마스킹 처리 (DB 저장용)
      const maskedResidentNumber = maskResidentNumber(formData.residentNumber);
      // 실제 주민번호 (마스터 어드민용)
      const rawResidentNumber = formData.residentNumber.replace(/[^0-9]/g, '').length >= 13 
        ? formatResidentNumber(formData.residentNumber) 
        : null;

      logger.log("Updating profile with data:", {
        user_id: user.id,
        hire_date: formData.hireDate || null,
        bank: formData.bank,
        bank_account: formData.bankAccount,
        contact: formData.contact,
        address: formData.address,
        detail_address: formData.detailAddress,
        resident_number: maskedResidentNumber,
        resident_number_raw: rawResidentNumber,
        updated_at: new Date().toISOString(),
        avatar: avatarUrl,
      });

      const { error: profileError } = await supabase
        .from("user_profiles")
        .upsert(
          {
            user_id: user.id,
            hire_date: formData.hireDate || null,
            bank: formData.bank,
            bank_account: formData.bankAccount,
            contact: formData.contact,
            address: formData.address,
            detail_address: formData.detailAddress,
            resident_number: maskedResidentNumber, // 마스킹된 주민번호 저장
            resident_number_raw: rawResidentNumber || null, // 실제 주민번호 저장 (마스터 어드민용)
            updated_at: new Date().toISOString(),
            avatar: avatarUrl, // 기존 avatarUrl 상태 유지
          },
          {
            onConflict: "user_id",
          }
        );

      if (profileError) {
        logger.error("Profile update error:", profileError);
        logger.error("Profile error details:", {
          message: profileError.message,
          details: profileError.details,
          hint: profileError.hint,
          code: profileError.code,
        });
        throw profileError;
      }

      setMessage({ type: "success", text: "프로필이 저장되었습니다." });

      setFormData((prev) => ({
        ...prev,
        name: formData.name,
        branch: formData.branch,
        team: formData.team,
        hireDate: formData.hireDate,
        bank: formData.bank,
        bankAccount: formData.bankAccount,
        contact: formData.contact,
        address: formData.address,
        detailAddress: formData.detailAddress,
        residentNumber: formData.residentNumber,
      }));

      updateUser({
        name: formData.name,
        branch: formData.branch,
        team: formData.team,
      });

      setTimeout(() => {
        setMessage({ type: "", text: "" });
      }, 3000);
    } catch (error) {
      logger.error("Profile update error:", error);
      setMessage({ type: "error", text: "프로필 저장에 실패했습니다." });
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangePassword = async () => {
    if (!user) return;

    if (formData.newPassword !== formData.confirmPassword) {
      setMessage({ type: "error", text: "새 비밀번호가 일치하지 않습니다." });
      return;
    }

    if (formData.newPassword.length < 6) {
      setMessage({ type: "error", text: "비밀번호는 6자 이상이어야 합니다." });
      return;
    }

    setIsChangingPassword(true);
    setMessage({ type: "", text: "" });

    try {
      const { error } = await supabase
        .from("user_passwords")
        .update({
          password_hash: btoa(
            btoa(formData.newPassword + "NMS_2024_SECURE_SALT") + "_SECURE"
          ),
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", user.id);

      if (error) {
        throw error;
      }

      setMessage({ type: "success", text: "비밀번호가 변경되었습니다." });

      setFormData({
        ...formData,
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
      });

      setTimeout(() => {
        setMessage({ type: "", text: "" });
      }, 3000);
    } catch (error) {
      logger.error("Password change error:", error);
      setMessage({
        type: "error",
        text: "비밀번호 변경에 실패했습니다. 다시 시도해주세요.",
      });
    } finally {
      setIsChangingPassword(false);
    }
  };

  if (!user) {
    return null;
  }

  // 원수사 지점 사용자는 프로필 접근 불가
  if (user.branch === "원수사") {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-300">페이지 이동 중...</p>
        </div>
      </div>
    );
  }

  // 한평생교육지점 사용자는 프로필 접근 불가
  if (user.branch === "한평생교육지점") {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-300">페이지 이동 중...</p>
        </div>
      </div>
    );
  }

  return (
    <ThemeWrapper>
      <div className="min-h-screen bg-white">
        <Header />

        <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="mb-8">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 mb-2">
                개인정보 수정
              </h1>
              <p className="text-gray-600">프로필 정보와 비밀번호를 관리하세요</p>
            </div>
          </div>
        </div>

        {message.text && (
          <div
            className={`mb-6 p-4 rounded-lg ${
              message.type === "success"
                ? "bg-green-50 border border-green-200 text-green-800"
                : "bg-red-50 border border-red-200 text-red-800"
            }`}
          >
            {message.text}
          </div>
        )}

        <div className="mb-8">
          <div className="border-b border-gray-200">
            <nav className="-mb-px flex space-x-8">
              <button
                onClick={() => setActiveTab("basic")}
                className={`py-2 px-1 border-b-2 font-medium text-sm transition-colors ${
                  activeTab === "basic"
                    ? "border-blue-500 text-blue-600"
                    : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
                }`}
              >
                <div className="flex items-center">
                  <User className="w-4 h-4 mr-2" />
                  <span className="text-sm font-semibold">기본정보 수정</span>
                </div>
              </button>
              <button
                onClick={() => setActiveTab("greeting")}
                className={`py-2 px-1 border-b-2 font-medium text-sm transition-colors ${
                  activeTab === "greeting"
                    ? "border-blue-500 text-blue-600"
                    : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
                }`}
              >
                <div className="flex items-center">
                  <MessageSquare className="w-4 h-4 mr-2" />
                  <span className="text-sm font-semibold">인사카드 기록</span>
                </div>
              </button>
              <button
                onClick={() => setActiveTab("password")}
                className={`py-2 px-1 border-b-2 font-medium text-sm transition-colors ${
                  activeTab === "password"
                    ? "border-blue-500 text-blue-600"
                    : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
                }`}
              >
                <div className="flex items-center">
                  <Lock className="w-4 h-4 mr-2" />
                  <span className="text-sm font-semibold">비밀번호 변경</span>
                </div>
              </button>
            </nav>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 p-6">
          {activeTab === "basic" && (
            <div className="space-y-6">
              <div className="text-center mb-8">
                <div className="relative inline-block">
                  <div className="w-32 h-32 rounded-full bg-gray-100 flex items-center justify-center overflow-hidden mb-4 mx-auto">
                    {avatarUrl && !imageLoadError ? (
                      <img
                        src={avatarUrl}
                        alt="Profile"
                        className="w-full h-full object-cover"
                        onError={() => {
                          logger.error("이미지 로드 실패:", avatarUrl);
                          setImageLoadError(true);
                          // 기본 아바타 URL 생성 (이름 기반)
                          const defaultAvatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                            formData.name || "User"
                          )}&background=3b82f6&color=ffffff&size=128`;
                          setAvatarUrl(defaultAvatar);
                        }}
                        onLoad={() => {
                          logger.log("이미지 로드 성공:", avatarUrl);
                          setImageLoadError(false);
                        }}
                      />
                    ) : (
                      <User className="w-16 h-16 text-gray-400" />
                    )}
                  </div>

                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading}
                    className="bg-blue-500 text-white px-4 py-2 rounded-lg hover:bg-blue-600 transition-colors disabled:opacity-50 flex items-center mx-auto"
                  >
                    {isUploading ? (
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                    ) : (
                      <Upload className="w-4 h-4 mr-2" />
                    )}
                    {isUploading ? "업로드 중..." : "사진 변경"}
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarUpload}
                    className="hidden"
                  />
                </div>
              </div>

              <div className="max-w-2xl mx-auto">
                <h3 className="text-lg font-extrabold text-gray-900 mb-4">
                  기본 정보
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                  <div>
                    <label className="block text-sm font-semibold text-gray-900 dark:text-gray-200 mb-3">
                      이름
                    </label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) =>
                        setFormData({ ...formData, name: e.target.value })
                      }
                      className="w-full bg-white dark:bg-gray-700 border-2 border-gray-200 dark:border-gray-600 rounded-xl px-4 py-3 text-gray-900 dark:text-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 hover:border-gray-300 dark:hover:border-gray-500"
                      placeholder="이름을 입력하세요"
                    />
                  </div>

                  {/* 지점 입력 필드 숨김 - 나중에 필요시 주석 해제
                  <div>
                    <label className="block text-sm font-semibold text-gray-900 dark:text-gray-200 mb-3">
                      지점
                    </label>
                    <select
                      value={formData.branch}
                      onChange={(e) =>
                        setFormData({ ...formData, branch: e.target.value })
                      }
                      className="w-full bg-white dark:bg-gray-700 border-2 border-gray-200 dark:border-gray-600 rounded-xl px-4 py-3 text-gray-900 dark:text-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 hover:border-gray-300 dark:hover:border-gray-500"
                    >
                      <option value="">지점을 선택하세요</option>
                      {availableBranches.map((branch) => (
                        <option key={branch} value={branch}>
                          {branch}
                        </option>
                      ))}
                    </select>
                  </div>
                  */}

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 dark:text-gray-200 mb-3">
                      팀
                    </label>
                    <select
                      value={formData.team}
                      onChange={(e) =>
                        setFormData({ ...formData, team: e.target.value })
                      }
                      className="w-full bg-white dark:bg-gray-700 border-2 border-gray-200 dark:border-gray-600 rounded-xl px-4 py-3 text-gray-900 dark:text-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 hover:border-gray-300 dark:hover:border-gray-500"
                    >
                      <option value="">팀을 선택하세요</option>
                      {availableTeams.map((team) => (
                        <option key={team} value={team}>
                          {team}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex justify-center">
                  <button
                    onClick={handleSaveProfile}
                    disabled={isSaving}
                    className="!bg-blue-600 dark:!bg-blue-700 text-white px-8 py-3 rounded-xl hover:!bg-blue-700 dark:hover:!bg-blue-800 transition-all duration-200 disabled:opacity-50 flex items-center font-semibold shadow-lg hover:shadow-xl transform hover:-translate-y-0.5"
                  >
                    {isSaving ? (
                      <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-3"></div>
                    ) : (
                      <Save className="w-5 h-5 mr-3" />
                    )}
                    {isSaving ? "저장 중..." : "정보 저장"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === "greeting" && (
            <div className="max-w-4xl mx-auto">
              <h3 className="text-lg font-extrabold text-gray-900 mb-6">
                인사카드 기록
              </h3>

              <div className="space-y-6">
                <div className="rounded-2xl mb-6">
           
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <label className="block text-sm font-semibold text-gray-900 dark:text-gray-200 mb-3">
                        입사일자
                      </label>
                      <input
                        type="date"
                        value={formData.hireDate}
                        onChange={(e) =>
                          setFormData({ ...formData, hireDate: e.target.value })
                        }
                        className="w-full bg-white dark:bg-gray-700 border-2 border-gray-200 dark:border-gray-600 rounded-xl px-4 py-3 text-gray-900 dark:text-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 hover:border-gray-300 dark:hover:border-gray-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-gray-900 dark:text-gray-200 mb-3">
                        은행
                      </label>
                      <select
                        value={formData.bank}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            bank: e.target.value,
                          })
                        }
                        className="w-full bg-white dark:bg-gray-700 border-2 border-gray-200 dark:border-gray-600 rounded-xl px-4 py-3 text-gray-900 dark:text-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 hover:border-gray-300 dark:hover:border-gray-500"
                      >
                        <option value="">은행을 선택하세요</option>
                        <option value="KB국민은행">KB국민은행</option>
                        <option value="신한은행">신한은행</option>
                        <option value="우리은행">우리은행</option>
                        <option value="하나은행">하나은행</option>
                        <option value="NH농협은행">NH농협은행</option>
                        <option value="IBK기업은행">IBK기업은행</option>
                        <option value="케이뱅크">케이뱅크</option>
                        <option value="카카오뱅크">카카오뱅크</option>
                        <option value="토스뱅크">토스뱅크</option>
                        <option value="새마을금고">새마을금고</option>
                        <option value="신협">신협</option>
                        <option value="우체국">우체국</option>
                        <option value="기타">기타</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-gray-900 dark:text-gray-200 mb-3">
                        계좌번호
                      </label>
                      <input
                        type="text"
                        value={formData.bankAccount}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            bankAccount: e.target.value,
                          })
                        }
                        placeholder="계좌번호를 입력하세요"
                        className="w-full bg-white dark:bg-gray-700 border-2 border-gray-200 dark:border-gray-600 rounded-xl px-4 py-3 text-gray-900 dark:text-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 hover:border-gray-300 dark:hover:border-gray-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-gray-900 dark:text-gray-200 mb-3">
                        연락처
                      </label>
                      <input
                        type="tel"
                        value={formatPhoneNumber(formData.contact)}
                        onChange={(e) => {
                          const formatted = formatPhoneNumber(e.target.value);
                          setFormData({
                            ...formData,
                            contact: formatted,
                          });
                        }}
                        onKeyDown={(e) => {
                          // 백스페이스나 삭제 키는 허용
                          if (e.key === 'Backspace' || e.key === 'Delete') {
                            return;
                          }
                          // 숫자만 허용
                          if (!/[0-9]/.test(e.key)) {
                            e.preventDefault();
                          }
                        }}
                        placeholder="010-0000-0000"
                        maxLength={13}
                        className="w-full bg-white dark:bg-gray-700 border-2 border-gray-200 dark:border-gray-600 rounded-xl px-4 py-3 text-gray-900 dark:text-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 hover:border-gray-300 dark:hover:border-gray-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl  mb-6">
              
                  <div className="space-y-6">
                    <div>
                      <label className="block text-sm font-semibold text-gray-900 dark:text-gray-200 mb-3">
                        주소
                      </label>
                      <div className="flex gap-3 mb-4">
                        <input
                          type="text"
                          value={formData.address}
                          onChange={(e) =>
                            setFormData({ ...formData, address: e.target.value })
                          }
                          placeholder="주소를 입력하세요"
                          className="flex-1 bg-white dark:bg-gray-700 border-2 border-gray-200 dark:border-gray-600 rounded-xl px-4 py-3 text-gray-900 dark:text-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 hover:border-gray-300 dark:hover:border-gray-500"
                        />
                        <button
                          type="button"
                          onClick={() => searchAddress('')}
                          disabled={isSearchingAddress}
                          className="px-6 py-3 !bg-blue-600 dark:!bg-blue-700 text-white rounded-xl hover:!bg-blue-700 dark:hover:!bg-blue-800 transition-all duration-200 disabled:opacity-50 flex items-center gap-2 font-semibold shadow-lg hover:shadow-xl"
                        >
                          {isSearchingAddress ? (
                            <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                          ) : (
                            <Search className="w-5 h-5" />
                          )}
                          주소 찾기
                        </button>
                      </div>
                      <input
                        type="text"
                        value={formData.detailAddress}
                        onChange={(e) =>
                          setFormData({ ...formData, detailAddress: e.target.value })
                        }
                        placeholder="상세주소를 입력하세요 (동/호수, 건물명 등)"
                        className="w-full bg-white dark:bg-gray-700 border-2 border-gray-200 dark:border-gray-600 rounded-xl px-4 py-3 text-gray-900 dark:text-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 hover:border-gray-300 dark:hover:border-gray-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-gray-900 dark:text-gray-200 mb-3">
                        주민번호
                      </label>
                      <input
                        type="text"
                        value={displayResidentNumber(formData.residentNumber, isResidentNumberFocused)}
                        onChange={(e) => {
                          const formatted = formatResidentNumber(e.target.value);
                          setFormData({
                            ...formData,
                            residentNumber: formatted,
                          });
                        }}
                        onFocus={() => setIsResidentNumberFocused(true)}
                        onBlur={() => setIsResidentNumberFocused(false)}
                        onKeyDown={(e) => {
                          // 백스페이스나 삭제 키는 허용
                          if (e.key === 'Backspace' || e.key === 'Delete') {
                            return;
                          }
                          // 숫자만 허용
                          if (!/[0-9]/.test(e.key)) {
                            e.preventDefault();
                          }
                        }}
                        placeholder="000000-0000000"
                        maxLength={14}
                        className="w-full bg-white dark:bg-gray-700 border-2 border-gray-200 dark:border-gray-600 rounded-xl px-4 py-3 text-gray-900 dark:text-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 hover:border-gray-300 dark:hover:border-gray-500"
                      />
                    </div>
                  </div>
                </div>


                <div className="text-center">
                  <button
                    onClick={handleSaveProfile}
                    disabled={isSaving}
                    className="!bg-blue-600 dark:!bg-blue-700 text-white px-8 py-4 rounded-2xl hover:!bg-blue-700 dark:hover:!bg-blue-800 transition-all duration-200 disabled:opacity-50 flex items-center mx-auto font-bold shadow-xl hover:shadow-2xl transform hover:-translate-y-1"
                  >
                    {isSaving ? (
                      <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-white mr-3"></div>
                    ) : (
                      <Save className="w-6 h-6 mr-3" />
                    )}
                    {isSaving ? "저장 중..." : "인사카드 정보 저장"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === "password" && (
            <div className="max-w-lg mx-auto">
              <div className=" p-8">
                <div className="text-left mb-8">
                
                  <h3 className="text-xl font-bold text-gray-900 mb-2">
                    비밀번호 변경
                  </h3>
               
                </div>

                <div className="space-y-6">
                  <div>
                    <label className="block text-sm font-semibold text-gray-900 dark:text-gray-200 mb-3">
                      새 비밀번호
                    </label>
                    <input
                      type="password"
                      value={formData.newPassword}
                      onChange={(e) =>
                        setFormData({ ...formData, newPassword: e.target.value })
                      }
                      placeholder="새 비밀번호를 입력하세요 (6자 이상)"
                      className="w-full bg-white dark:bg-gray-700 border-2 border-gray-200 dark:border-gray-600 rounded-xl px-4 py-3 text-gray-900 dark:text-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 hover:border-gray-300 dark:hover:border-gray-500"
                    />
                    {formData.newPassword && formData.newPassword.length < 6 && (
                      <p className="text-red-500 text-sm mt-2">
                        비밀번호는 6자 이상이어야 합니다
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 dark:text-gray-200 mb-3">
                      새 비밀번호 확인
                    </label>
                    <input
                      type="password"
                      value={formData.confirmPassword}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          confirmPassword: e.target.value,
                        })
                      }
                      placeholder="새 비밀번호를 다시 입력하세요"
                      className="w-full bg-white dark:bg-gray-700 border-2 border-gray-200 dark:border-gray-600 rounded-xl px-4 py-3 text-gray-900 dark:text-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 hover:border-gray-300 dark:hover:border-gray-500"
                    />
                    {formData.confirmPassword && formData.newPassword !== formData.confirmPassword && (
                      <p className="text-red-500 text-sm mt-2">
                        비밀번호가 일치하지 않습니다
                      </p>
                    )}
                    {formData.confirmPassword && formData.newPassword === formData.confirmPassword && formData.newPassword.length >= 6 && (
                      <p className="text-green-500 text-sm mt-2">
                        ✓ 비밀번호가 일치합니다
                      </p>
                    )}
                  </div>

                  <div className="pt-4">
                    <button
                      onClick={handleChangePassword}
                      disabled={
                        isChangingPassword ||
                        !formData.newPassword ||
                        !formData.confirmPassword ||
                        formData.newPassword !== formData.confirmPassword ||
                        formData.newPassword.length < 6
                      }
                      className="w-full bg-red-500 text-white px-8 py-4 rounded-2xl hover:bg-red-600 transition-all duration-200 disabled:opacity-50 flex items-center justify-center font-bold shadow-xl hover:shadow-2xl transform hover:-translate-y-1 disabled:transform-none"
                    >
                      {isChangingPassword ? (
                        <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-white mr-3"></div>
                      ) : (
                        <Lock className="w-6 h-6 mr-3" />
                      )}
                      {isChangingPassword ? "변경 중..." : "비밀번호 변경"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
        </div>
      </div>
    </ThemeWrapper>
  );
}
