"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback } from "react";
import Header from "@/components/Navigation";
import { getPostsWithPagination, canWritePost } from "@/lib/board";
import { Post } from "@/types/board";
import EditIcon from "@mui/icons-material/Edit";
import styles from "./page.module.css";
import { supabase } from "@/lib/supabase";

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

      // 1. 공지사항은 항상 전체 조회 (페이징 없이)
      const noticeResult = await getPostsWithPagination(
        "공지사항",
        1,
        1000, // 공지사항 전체
        searchQuery,
        searchType,
        timeFilter
      );
      setNotices(noticeResult.posts);

      // 2. 선택된 카테고리가 공지사항이면 공지만 표시
      if (selectedCategory === "공지사항") {
        setPosts(noticeResult.posts);
        setTotalPages(1); // 공지는 한 페이지에 모두
        setRegularPosts([]);
      } else {
        // 3. 일반 게시글만 페이징 처리 (공지사항 제외)
        // 공지사항을 제외한 게시글 개수 먼저 계산
        let countQuery = supabase
          .from("posts")
          .select("*", { count: "exact", head: true })
          .eq("status", "published")
          .neq("category", "공지사항"); // 공지사항 제외

        if (selectedCategory !== "전체") {
          countQuery = countQuery.eq("category", selectedCategory);
        }

        if (searchQuery && searchQuery.trim()) {
          if (searchType === "제목") {
            countQuery = countQuery.ilike("title", `%${searchQuery}%`);
          } else if (searchType === "내용") {
            countQuery = countQuery.ilike("content", `%${searchQuery}%`);
          }
        }

        const { count } = await countQuery;

        // 일반 게시글 조회
        const offset = (currentPage - 1) * 10;
        let postsQuery = supabase
          .from("posts")
          .select("*")
          .eq("status", "published")
          .neq("category", "공지사항") // 공지사항 제외
          .order("is_pinned", { ascending: false })
          .order("created_at", { ascending: false })
          .range(offset, offset + 9);

        if (selectedCategory !== "전체") {
          postsQuery = postsQuery.eq("category", selectedCategory);
        }

        if (searchQuery && searchQuery.trim()) {
          if (searchType === "제목") {
            postsQuery = postsQuery.ilike("title", `%${searchQuery}%`);
          } else if (searchType === "내용") {
            postsQuery = postsQuery.ilike("content", `%${searchQuery}%`);
          }
        }

        const { data: postsData, error: postsError } = await postsQuery;

        if (postsError) {
          logger.error("게시글 조회 오류:", postsError);
          setPosts([]);
          setRegularPosts([]);
          setTotalPages(1);
          return;
        }

        // 댓글 수와 좋아요 수 조회
        if (postsData && postsData.length > 0) {
          const postIds = postsData.map((post) => post.id);

          // 댓글 수 조회
          const { data: commentsData } = await supabase
            .from("post_comments")
            .select("post_id")
            .in("post_id", postIds);

          // 좋아요 수 조회
          const { data: likesData } = await supabase
            .from("post_likes")
            .select("post_id")
            .in("post_id", postIds);

          // 댓글 수 계산
          const commentsCountMap = new Map<string, number>();
          commentsData?.forEach((comment) => {
            const count = commentsCountMap.get(comment.post_id) || 0;
            commentsCountMap.set(comment.post_id, count + 1);
          });

          // 좋아요 수 계산
          const likesCountMap = new Map<string, number>();
          likesData?.forEach((like) => {
            const count = likesCountMap.get(like.post_id) || 0;
            likesCountMap.set(like.post_id, count + 1);
          });

          // 게시글에 댓글 수와 좋아요 수 추가
          const postsWithCounts = postsData.map((post) => ({
            ...post,
            comment_count: commentsCountMap.get(post.id) || 0,
            like_count: likesCountMap.get(post.id) || 0,
          }));

          setPosts(postsWithCounts);
          setRegularPosts(postsWithCounts);
        } else {
          setPosts(postsData || []);
          setRegularPosts(postsData || []);
        }

        setTotalPages(Math.ceil((count || 0) / 10));
      }
    } catch (error) {
      logger.error("게시글 조회 오류:", error);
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
      logger.error("권한 확인 오류:", error);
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

        {/* 페이지네이션 */}
        {totalPages > 1 && (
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
      </div>
    </div>
  );
}
