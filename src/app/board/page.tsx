"use client";

import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback } from "react";
import Header from "@/components/Navigation";
import { getPostsWithPagination, canWritePost } from "@/lib/board";
import { Post } from "@/types/board";
import EditIcon from "@mui/icons-material/Edit";
import styles from "./page.module.css";

export default function BoardPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [posts, setPosts] = useState<Post[]>([]);
  const [notices, setNotices] = useState<Post[]>([]);
  const [regularPosts, setRegularPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState("전체"); // "메인" 탭의 실제 값
  const [canWrite, setCanWrite] = useState(false);

  // 페이징 및 검색 상태
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchType, setSearchType] = useState("전체");
  const [timeFilter, setTimeFilter] = useState("전체기간");

  const categories = ["전체", "공지사항", "업무공지", "회사 알림", "일반"];
  const categoryMapping: { [key: string]: string } = {
    전체: "전체",
    공지사항: "공지사항",
    업무공지: "업무 공지",
    "회사 알림": "회사 알림",
    일반: "일반",
  };

  // 게시글 목록 조회
  const fetchPosts = useCallback(async () => {
    if (!user) return;

    try {
      setLoading(true);
      const result = await getPostsWithPagination(
        selectedCategory === "전체" ? undefined : selectedCategory,
        currentPage,
        10,
        searchQuery,
        searchType,
        timeFilter
      );

      setPosts(result.posts);
      setTotalPages(result.totalPages);

      // 공지사항과 일반 게시글 분리
      const noticePosts = result.posts.filter(
        (post) => post.category === "공지사항"
      );
      const regularPostsData = result.posts.filter(
        (post) => post.category !== "공지사항"
      );

      setNotices(noticePosts);
      setRegularPosts(regularPostsData);
    } catch (error) {
      console.error("게시글 조회 오류:", error);
    } finally {
      setLoading(false);
    }
  }, [
    user,
    selectedCategory,
    currentPage,
    searchQuery,
    searchType,
    timeFilter,
  ]);

  // 권한 확인
  const checkWritePermission = useCallback(async () => {
    if (!user) return;

    try {
      const hasPermission = await canWritePost(
        user.id,
        selectedCategory === "전체" ? "일반" : selectedCategory
      );
      setCanWrite(hasPermission);
    } catch (error) {
      console.error("권한 확인 오류:", error);
    }
  }, [user, selectedCategory]);

  // 카테고리 변경
  const handleCategoryChange = (displayCategory: string) => {
    const actualCategory = categoryMapping[displayCategory] || displayCategory;
    setSelectedCategory(actualCategory);
  };

  // 게시글 클릭
  const handlePostClick = (postId: string) => {
    router.push(`/board/${postId}`);
  };

  // 글쓰기 버튼 클릭
  const handleWritePost = () => {
    router.push("/board/write");
  };

  // 검색 핸들러
  const handleSearch = () => {
    setCurrentPage(1); // 검색 시 첫 페이지로 이동
    fetchPosts();
  };

  // 페이지 변경 핸들러
  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  // 검색어 입력 핸들러
  const handleSearchInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(e.target.value);
  };

  // 검색 타입 변경 핸들러
  const handleSearchTypeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSearchType(e.target.value);
  };

  // 시간 필터 변경 핸들러
  const handleTimeFilterChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setTimeFilter(e.target.value);
  };

  // Enter 키로 검색
  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      handleSearch();
    }
  };

  useEffect(() => {
    fetchPosts();
    checkWritePermission();
  }, [fetchPosts, checkWritePermission]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">로그인 페이지로 이동 중...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className=" flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">로그인 페이지로 이동 중...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen ">
      <Header />

      <div className={styles.container}>
        {/* 헤더 */}
        <div className={styles.header}>
          <h1 className={styles.title}>게시판</h1>
        </div>

        {/* 카테고리 필터와 글쓰기 버튼 */}
        <div className={styles.headerActions}>
          {/* 카테고리 필터 */}
          <div className={styles.categoryFilter}>
            {categories.map((displayCategory) => {
              const actualCategory =
                categoryMapping[displayCategory] || displayCategory;
              return (
                <button
                  key={displayCategory}
                  onClick={() => handleCategoryChange(displayCategory)}
                  className={`${styles.categoryButton} ${
                    selectedCategory === actualCategory ? styles.active : ""
                  }`}
                >
                  {displayCategory}
                </button>
              );
            })}
          </div>

          {/* 글쓰기 버튼 */}
          {canWrite && (
            <button onClick={handleWritePost} className={styles.writeButton}>
              <EditIcon className="w-4 h-4" />
              글쓰기
            </button>
          )}
        </div>

        {/* 게시판 테이블 */}
        {loading ? (
          <div className={styles.loading}>게시글을 불러오는 중...</div>
        ) : posts.length === 0 ? (
          <div className={styles.emptyState}>
            <h3>게시글이 없습니다</h3>
            <p>첫 번째 게시글을 작성해보세요!</p>
          </div>
        ) : (
          <table className={styles.boardTable}>
            <thead className={styles.tableHeader}>
              <tr>
                <th>말머리</th>
                <th>제목</th>
                <th>작성자</th>
                <th>작성일</th>
                <th>조회수</th>
                <th className={styles.sortable}>좋아요</th>
              </tr>
            </thead>
            <tbody>
              {/* 공지사항 (상단 고정) */}
              {notices.map((post, index) => (
                <tr
                  key={`notice-${post.id}`}
                  onClick={() => handlePostClick(post.id)}
                  className={`${styles.postRow} ${styles.notice}`}
                >
                  <td
                    className={`${styles.postCell} ${styles.postCategory} ${styles.notice}`}
                  >
                    공지
                  </td>
                  <td className={`${styles.postCell} ${styles.postTitle}`}>
                    <div className={styles.titleContent}>
                      <span className={styles.noticeTitle}>{post.title}</span>
                      {(post as any).comment_count > 0 && (
                        <span className={styles.commentNumber}>
                          [{(post as any).comment_count}]
                        </span>
                      )}
                      {(post as any).has_new_comments && (
                        <span className={styles.commentN}>N</span>
                      )}
                      {(() => {
                        const oneDayAgo = new Date();
                        oneDayAgo.setDate(oneDayAgo.getDate() - 1);
                        const isNewPost = new Date(post.created_at) > oneDayAgo;
                        return (
                          isNewPost && (
                            <span className={styles.newPostN}>N</span>
                          )
                        );
                      })()}
                    </div>
                  </td>
                  <td className={`${styles.postCell} ${styles.postAuthor}`}>
                    <div className={styles.authorName}>{post.user_name}</div>
                    <span
                      className={`${styles.authorLevel} ${
                        Math.random() > 0.5
                          ? "s"
                          : Math.random() > 0.3
                          ? "purple"
                          : Math.random() > 0.1
                          ? "green"
                          : "blue"
                      }`}
                    >
                      {Math.random() > 0.5
                        ? "S"
                        : Math.floor(Math.random() * 4) + 1}
                    </span>
                  </td>
                  <td className={`${styles.postCell} ${styles.postDate}`}>
                    {new Date(post.created_at).toLocaleDateString("ko-KR", {
                      year: "numeric",
                      month: "2-digit",
                      day: "2-digit",
                    })}
                  </td>
                  <td className={`${styles.postCell} ${styles.postViews}`}>
                    {(post as any).view_count || 0}
                  </td>
                  <td className={`${styles.postCell} ${styles.postLikes}`}>
                    {(post as any).like_count || 0}
                  </td>
                </tr>
              ))}

              {/* 일반 게시글 */}
              {regularPosts.map((post, index) => (
                <tr
                  key={post.id}
                  onClick={() => handlePostClick(post.id)}
                  className={styles.postRow}
                >
                  <td
                    className={`${styles.postCell} ${styles.postCategory} ${styles.regular}`}
                  >
                    {post.category === "일반"
                      ? "일반"
                      : post.category === "업무 공지"
                      ? "게임"
                      : "자유"}
                  </td>
                  <td className={`${styles.postCell} ${styles.postTitle}`}>
                    <div className={styles.titleContent}>
                      <span>{post.title}</span>
                      {(post as any).comment_count > 0 && (
                        <span className={styles.commentNumber}>
                          [{(post as any).comment_count}]
                        </span>
                      )}
                      {(post as any).has_new_comments && (
                        <span className={styles.commentN}>N</span>
                      )}
                      {(() => {
                        const oneDayAgo = new Date();
                        oneDayAgo.setDate(oneDayAgo.getDate() - 1);
                        const isNewPost = new Date(post.created_at) > oneDayAgo;
                        return (
                          isNewPost && (
                            <span className={styles.newPostN}>N</span>
                          )
                        );
                      })()}
                    </div>
                  </td>
                  <td className={`${styles.postCell} ${styles.postAuthor}`}>
                    <div className={styles.authorName}>{post.user_name}</div>
                    <span
                      className={`${styles.authorLevel} ${
                        Math.random() > 0.5
                          ? "s"
                          : Math.random() > 0.3
                          ? "purple"
                          : Math.random() > 0.1
                          ? "green"
                          : "blue"
                      }`}
                    >
                      {Math.random() > 0.5
                        ? "S"
                        : Math.floor(Math.random() * 4) + 1}
                    </span>
                  </td>
                  <td className={`${styles.postCell} ${styles.postDate}`}>
                    {new Date(post.created_at).toLocaleDateString("ko-KR", {
                      year: "numeric",
                      month: "2-digit",
                      day: "2-digit",
                    })}
                  </td>
                  <td className={`${styles.postCell} ${styles.postViews}`}>
                    {(post as any).view_count || 0}
                  </td>
                  <td className={`${styles.postCell} ${styles.postLikes}`}>
                    {(post as any).like_count || 0}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {/* 페이징 */}
        {totalPages > 1 && (
          <div className={styles.pagination}>
            {currentPage > 1 && (
              <button
                onClick={() => handlePageChange(currentPage - 1)}
                className={styles.paginationArrow}
              >
                ‹
              </button>
            )}

            {Array.from({ length: Math.min(10, totalPages) }, (_, i) => {
              const startPage = Math.max(1, currentPage - 5);
              const page = startPage + i;
              if (page > totalPages) return null;

              return (
                <button
                  key={page}
                  onClick={() => handlePageChange(page)}
                  className={`${styles.paginationButton} ${
                    currentPage === page ? styles.active : ""
                  }`}
                >
                  {page}
                </button>
              );
            })}

            {currentPage < totalPages && (
              <button
                onClick={() => handlePageChange(currentPage + 1)}
                className={styles.paginationArrow}
              >
                ›
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
