"use client";

import { useState, useEffect } from "react";
import { Search, User, Check } from "lucide-react";
import styles from "./UserSelector.module.css";

export interface AssignableUser {
  id: string;
  name: string;
  email: string;
  branch: string;
  role?: string;
}

interface UserSelectorProps {
  selectedUserIds: string[];
  onSelectionChange: (userIds: string[]) => void;
  multiSelect?: boolean;
  searchPlaceholder?: string;
}

export default function UserSelector({
  selectedUserIds,
  onSelectionChange,
  multiSelect = true,
  searchPlaceholder = "사용자 검색...",
}: UserSelectorProps) {
  const [users, setUsers] = useState<AssignableUser[]>([]);
  const [filteredUsers, setFilteredUsers] = useState<AssignableUser[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedBranch, setSelectedBranch] = useState<string>("");

  // 사용자 목록 로드
  useEffect(() => {
    loadUsers();
  }, []);

  // 검색 및 필터링
  useEffect(() => {
    let filtered = users;

    // 검색어 필터
    if (searchTerm) {
      filtered = filtered.filter(
        (user) =>
          user.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          user.email.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    // 지점 필터
    if (selectedBranch) {
      filtered = filtered.filter((user) => user.branch === selectedBranch);
    }

    setFilteredUsers(filtered);
  }, [searchTerm, selectedBranch, users]);

  const loadUsers = async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch("/api/users/assignable", {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "사용자 목록을 불러올 수 없습니다.");
      }

      const data = await response.json();
      setUsers(data.users || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "사용자 목록을 불러올 수 없습니다.");
    } finally {
      setLoading(false);
    }
  };

  const handleUserToggle = (userId: string) => {
    if (multiSelect) {
      if (selectedUserIds.includes(userId)) {
        onSelectionChange(selectedUserIds.filter((id) => id !== userId));
      } else {
        onSelectionChange([...selectedUserIds, userId]);
      }
    } else {
      onSelectionChange([userId]);
    }
  };

  const handleSelectAll = () => {
    if (selectedUserIds.length === filteredUsers.length) {
      onSelectionChange([]);
    } else {
      onSelectionChange(filteredUsers.map((user) => user.id));
    }
  };

  // 지점 목록 추출
  const branches = Array.from(new Set(users.map((user) => user.branch))).sort();

  return (
    <div className={styles.container}>
      {/* 검색 및 필터 */}
      <div className={styles.searchSection}>
        <div className={styles.searchInputWrapper}>
          <Search size={18} className={styles.searchIcon} />
          <input
            type="text"
            placeholder={searchPlaceholder}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className={styles.searchInput}
          />
        </div>
        {branches.length > 0 && (
          <select
            value={selectedBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
            className={styles.branchSelect}
          >
            <option value="">전체 지점</option>
            {branches.map((branch) => (
              <option key={branch} value={branch}>
                {branch}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* 선택 정보 */}
      {multiSelect && (
        <div className={styles.selectionInfo}>
          <span>
            {selectedUserIds.length}명 선택됨
          </span>
          {filteredUsers.length > 0 && (
            <button
              type="button"
              onClick={handleSelectAll}
              className={styles.selectAllBtn}
            >
              {selectedUserIds.length === filteredUsers.length ? "전체 해제" : "전체 선택"}
            </button>
          )}
        </div>
      )}

      {/* 에러 메시지 */}
      {error && (
        <div className={styles.errorMessage}>
          {error}
        </div>
      )}

      {/* 사용자 목록 */}
      <div className={styles.userList}>
        {loading ? (
          <div className={styles.loading}>로딩 중...</div>
        ) : filteredUsers.length === 0 ? (
          <div className={styles.emptyState}>
            {searchTerm || selectedBranch ? "검색 결과가 없습니다." : "사용자가 없습니다."}
          </div>
        ) : (
          filteredUsers.map((user) => {
            const isSelected = selectedUserIds.includes(user.id);
            return (
              <div
                key={user.id}
                className={`${styles.userItem} ${isSelected ? styles.selected : ""}`}
                onClick={() => handleUserToggle(user.id)}
              >
                <div className={styles.checkbox}>
                  {isSelected && <Check size={16} />}
                </div>
                <div className={styles.userIcon}>
                  <User size={20} />
                </div>
                <div className={styles.userInfo}>
                  <div className={styles.userName}>{user.name}</div>
                  <div className={styles.userDetails}>
                    <span className={styles.userEmail}>{user.email}</span>
                    {user.branch && (
                      <span className={styles.userBranch}>{user.branch}</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}


















