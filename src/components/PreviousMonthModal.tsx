"use client";

import React, { useState } from "react";
import { X } from "lucide-react";
import IndividualRegisterForm from "./IndividualRegisterForm";
import BulkUploadModal from "./BulkUploadModal";
import { User } from "@/types/user";

interface PreviousMonthModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  onSuccess?: () => void;
}

export default function PreviousMonthModal({
  isOpen,
  onClose,
  user,
  onSuccess,
}: PreviousMonthModalProps) {
  const [registrationType, setRegistrationType] = useState<"individual" | "bulk" | null>(null);

  if (!isOpen) return null;

  // 개별등록 모달이 열려있으면 IndividualRegisterForm을 표시
  if (registrationType === "individual") {
    return (
      <IndividualRegisterForm
        isOpen={true}
        onClose={() => {
          setRegistrationType(null);
          onClose();
          if (onSuccess) onSuccess();
        }}
        onSuccess={() => {
          setRegistrationType(null);
          onClose();
          if (onSuccess) onSuccess();
        }}
        user={user!}
        isPreviousMonth={true}
      />
    );
  }

  // 일괄등록 모달이 열려있으면 BulkUploadModal을 표시
  if (registrationType === "bulk") {
    return (
      <BulkUploadModal
        isOpen={true}
        onClose={() => {
          setRegistrationType(null);
          onClose();
          if (onSuccess) onSuccess();
        }}
        onSuccess={() => {
          setRegistrationType(null);
          onClose();
          if (onSuccess) onSuccess();
        }}
        user={user!}
        isPreviousMonth={true}
      />
    );
  }

  // 초기 선택 화면
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#00000070] bg-opacity-50">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-md w-full mx-4">
        <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-xl font-bold text-gray-900 dark:text-white">전월처리</h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
          >
            <X size={24} />
          </button>
        </div>

        <div className="p-6">
          <p className="text-gray-600 dark:text-gray-400 mb-6">
            전월처리로 등록할 방식을 선택해주세요.
          </p>

          <div className="space-y-3">
            <button
              onClick={() => setRegistrationType("individual")}
              className="w-full bg-blue-600 dark:bg-blue-700 text-white px-6 py-3 rounded-lg hover:bg-blue-700 dark:hover:bg-blue-800 transition-all font-semibold shadow-sm"
            >
              개별등록
            </button>
            <button
              onClick={() => setRegistrationType("bulk")}
              className="w-full bg-blue-600 dark:bg-blue-700 text-white px-6 py-3 rounded-lg hover:bg-blue-700 dark:hover:bg-blue-800 transition-all font-semibold shadow-sm"
            >
              일괄등록
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

