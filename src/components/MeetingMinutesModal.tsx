"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";
import { X, Save, Calendar, MapPin, Users, FileText, CheckSquare, AlertCircle } from "lucide-react";
import styles from "./MeetingMinutesModal.module.css";

interface MeetingMinutes {
  id: string;
  meeting_date: string;
  location: string;
  writer: string;
  attendees: string[];
  content: string;
  decisions: string;
  special_notes: string;
  created_at: string;
  updated_at: string;
}

interface MeetingMinutesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: () => void;
  initialData?: MeetingMinutes | null;
  canEdit?: boolean;
}

export default function MeetingMinutesModal({
  isOpen,
  onClose,
  onSave,
  initialData,
  canEdit = true,
}: MeetingMinutesModalProps) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    meeting_date: "",
    location: "",
    writer: "",
    attendees: [] as string[],
    content: "",
    decisions: "",
    special_notes: "",
  });
  const [attendeeInput, setAttendeeInput] = useState("");

  const isEditable = !initialData || canEdit;

  const getAttendeeInitials = (name: string) => {
    const trimmed = name?.trim();
    if (!trimmed) {
      return "";
    }

    const tokens = trimmed.split(/\s+/);
    if (tokens.length === 1) {
      return tokens[0].charAt(0).toUpperCase();
    }

    const first = tokens[0].charAt(0).toUpperCase();
    const last = tokens[tokens.length - 1].charAt(0).toUpperCase();
    return `${first}${last}`;
  };

  // 초기 데이터 설정
  useEffect(() => {
    if (initialData) {
      setFormData({
        meeting_date: initialData.meeting_date,
        location: initialData.location,
        writer: initialData.writer,
        attendees: initialData.attendees,
        content: initialData.content,
        decisions: initialData.decisions || "",
        special_notes: initialData.special_notes || "",
      });
    } else {
      setFormData({
        meeting_date: "",
        location: "",
        writer: user?.name || "",
        attendees: [],
        content: "",
        decisions: "",
        special_notes: "",
      });
    }
  }, [initialData, user]);

  // 참석자 추가
  const addAttendee = () => {
    if (attendeeInput.trim() && !formData.attendees.includes(attendeeInput.trim())) {
      setFormData(prev => ({
        ...prev,
        attendees: [...prev.attendees, attendeeInput.trim()]
      }));
      setAttendeeInput("");
    }
  };

  // 참석자 제거
  const removeAttendee = (index: number) => {
    setFormData(prev => ({
      ...prev,
      attendees: prev.attendees.filter((_, i) => i !== index)
    }));
  };

  // 폼 제출
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!isEditable) {
      return;
    }

    if (!formData.meeting_date || !formData.location || !formData.writer || !formData.content) {
      alert("필수 항목을 모두 입력해주세요.");
      return;
    }

    try {
      setLoading(true);

      const data = {
        meeting_date: formData.meeting_date,
        location: formData.location,
        writer: formData.writer,
        attendees: formData.attendees,
        content: formData.content,
        decisions: formData.decisions,
        special_notes: formData.special_notes,
      };

      if (initialData) {
        // 수정
        const { error } = await supabase
          .from("meeting_minutes")
          .update(data)
          .eq("id", initialData.id);

        if (error) throw error;
        alert("회의록이 수정되었습니다.");
      } else {
        // 생성
        const { error } = await supabase
          .from("meeting_minutes")
          .insert(data);

        if (error) throw error;
        alert("회의록이 생성되었습니다.");
      }

      onSave();
      onClose();
    } catch (error) {
      logger.error("회의록 저장 오류:", error);
      alert("회의록 저장 중 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className={styles.modalOverlay}>
      <div className={styles.modal}>
        <div className={styles.modalHeader}>
          <h2 className={styles.modalTitle}>
            {initialData ? "회의록 수정" : "회의록 작성"}
          </h2>
          <button onClick={onClose} className={styles.closeButton}>
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className={styles.modalContent}>
          <div className={styles.formGrid}>
            {/* 회의일 */}
            <div className={styles.formGroup}>
              <label className={styles.formLabel}>
                <Calendar size={16} />
                회의일 *
              </label>
              <input
                type="date"
                value={formData.meeting_date}
                onChange={(e) => setFormData(prev => ({ ...prev, meeting_date: e.target.value }))}
                className={styles.formInput}
                disabled={!isEditable}
                required
              />
            </div>

            {/* 장소 */}
            <div className={styles.formGroup}>
              <label className={styles.formLabel}>
                <MapPin size={16} />
                장소 *
              </label>
              <input
                type="text"
                value={formData.location}
                onChange={(e) => setFormData(prev => ({ ...prev, location: e.target.value }))}
                className={styles.formInput}
                placeholder="회의실 또는 장소를 입력하세요"
                disabled={!isEditable}
                required
              />
            </div>

            {/* 작성자 */}
            <div className={styles.formGroup}>
              <label className={styles.formLabel}>
                <FileText size={16} />
                작성자 *
              </label>
              <input
                type="text"
                value={formData.writer}
                onChange={(e) => setFormData(prev => ({ ...prev, writer: e.target.value }))}
                className={styles.formInput}
                placeholder="작성자 이름을 입력하세요"
                disabled={!isEditable}
                required
              />
            </div>

            {/* 참석자 */}
            <div className={styles.formGroup}>
              <label className={styles.formLabel}>
                <Users size={16} />
                참석자
              </label>
              <div className={styles.attendeeInputGroup}>
                <input
                  type="text"
                  value={attendeeInput}
                  onChange={(e) => setAttendeeInput(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && (e.preventDefault(), addAttendee())}
                  className={styles.formInput}
                  placeholder="참석자 이름을 입력하고 Enter를 누르세요"
                  disabled={!isEditable}
                />
                <button
                  type="button"
                  onClick={addAttendee}
                  className={styles.addButton}
                  disabled={!isEditable}
                >
                  추가
                </button>
              </div>
              {formData.attendees.length > 0 && (
                <div className={styles.attendeeList}>
                  {formData.attendees.map((attendee, index) => (
                    <span key={index} className={styles.attendeeTag}>
                      <span className={styles.attendeeAvatar}>
                        {getAttendeeInitials(attendee)}
                      </span>
                      <span className={styles.attendeeName}>{attendee}</span>
                      <button
                        type="button"
                        onClick={() => removeAttendee(index)}
                        className={styles.removeButton}
                        disabled={!isEditable}
                        aria-label={`${attendee} 삭제`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 회의 내용 */}
          <div className={styles.formGroup}>
            <label className={styles.formLabel}>
              <FileText size={16} />
              회의 내용 *
            </label>
            <textarea
              value={formData.content}
              onChange={(e) => setFormData(prev => ({ ...prev, content: e.target.value }))}
              className={styles.formTextarea}
              placeholder="회의에서 논의된 내용을 상세히 기록하세요"
              rows={6}
              disabled={!isEditable}
              required
            />
          </div>

          {/* 결정사항 */}
          <div className={styles.formGroup}>
            <label className={styles.formLabel}>
              <CheckSquare size={16} />
              결정사항
            </label>
            <textarea
              value={formData.decisions}
              onChange={(e) => setFormData(prev => ({ ...prev, decisions: e.target.value }))}
              className={styles.formTextarea}
              placeholder="회의에서 결정된 사항들을 기록하세요"
              rows={4}
              disabled={!isEditable}
            />
          </div>

          {/* 특이사항 */}
          <div className={styles.formGroup}>
            <label className={styles.formLabel}>
              <AlertCircle size={16} />
              특이사항
            </label>
            <textarea
              value={formData.special_notes}
              onChange={(e) => setFormData(prev => ({ ...prev, special_notes: e.target.value }))}
              className={styles.formTextarea}
              placeholder="특별히 기록해야 할 사항이 있다면 입력하세요"
              rows={3}
              disabled={!isEditable}
            />
          </div>

          <div className={styles.modalFooter}>
            <button
              type="button"
              onClick={onClose}
              className={styles.cancelButton}
            >
              취소
            </button>
            {isEditable ? (
              <button
                type="submit"
                disabled={loading}
                className={styles.saveButton}
              >
                {loading ? "저장 중..." : (initialData ? "수정" : "저장")}
              </button>
            ) : (
              <span className={styles.readOnlyNotice}>작성자만 수정할 수 있습니다.</span>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
