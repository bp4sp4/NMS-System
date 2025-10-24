"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback } from "react";
import Header from "@/components/Navigation";
import { getPostsWithPagination, canWritePost } from "@/lib/board";
import { Post } from "@/types/board";
import EditIcon from "@mui/icons-material/Edit";
import { Heart } from "lucide-react";
import styles from "./page.module.css";
import { supabase } from "@/lib/supabase";
import Image from "next/image";
import BoardDetailModal from "@/components/BoardDetailModal";

export default function BoardPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [posts, setPosts] = useState<Post[]>([]);
  const [notices, setNotices] = useState<Post[]>([]);
  const [regularPosts, setRegularPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState("공지사항"); // "메인" 탭의 실제 값
  const [canWrite, setCanWrite] = useState(false);

  // 페이징 및 검색 상태
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchType, setSearchType] = useState("전체");
  const [timeFilter, setTimeFilter] = useState("전체기간");
  
  // 게시판 모달 상태
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);

  const categories = ["공지사항", "업무공지", "회사 알림"];
  const categoryMapping: { [key: string]: string } = {
    공지사항: "공지사항",
    업무공지: "업무 공지",
    "회사 알림": "회사 알림",
  };

  // 게시글 목록 조회
  const fetchPosts = useCallback(async () => {
    if (!user) return;

    try {
      setLoading(true);

      let pinnedNotices: Post[] = [];
      let regularPosts: Post[] = [];
      let totalCount = 0;

      // 특정 카테고리: 해당 카테고리의 핀된 공지사항 + 일반 게시글 (페이징)
      const categoryPostsResult = await getPostsWithPagination(
        selectedCategory,
        currentPage,
        10, // 페이지당 10개
        searchQuery,
        searchType,
        timeFilter
      );

      // 핀된 공지사항과 일반 게시글 분리
      pinnedNotices = categoryPostsResult.posts.filter(
        (post) => post.is_pinned
      );
      regularPosts = categoryPostsResult.posts.filter(
        (post) => !post.is_pinned
      );
      totalCount = categoryPostsResult.totalCount || 0;

      // 결과 설정
      setNotices(pinnedNotices);
      setRegularPosts(regularPosts);
      setPosts([...pinnedNotices, ...regularPosts]); // 전체 게시글 (핀된 것 먼저)
      setTotalPages(Math.ceil(totalCount / 10)); // 페이지당 10개로 계산
    } catch (error) {
      logger.error("게시글 조회 오류:", error);
      setPosts([]);
      setNotices([]);
      setRegularPosts([]);
      setTotalPages(1);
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
    setCurrentPage(1); // 카테고리 변경 시 첫 페이지로 이동
  };

  // 게시글 클릭
  const handlePostClick = (postId: string) => {
    if (selectedCategory === "회사 알림") {
      // 회사알림은 모달로 표시
      setSelectedPostId(postId);
      setIsModalOpen(true);
    } else {
      // 다른 카테고리는 상세페이지로 이동
      router.push(`/board/${postId}`);
    }
  };

  // 모달 닫기 핸들러
  const handleModalClose = () => {
    setIsModalOpen(false);
    setSelectedPostId(null);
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
    setCurrentPage(1); // 검색 타입 변경 시 첫 페이지로 이동
  };

  // 시간 필터 변경 핸들러
  const handleTimeFilterChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setTimeFilter(e.target.value);
    setCurrentPage(1); // 시간 필터 변경 시 첫 페이지로 이동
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
        ) : selectedCategory === "회사 알림" ? (
          /* 회사 알림 - 카드 형태 */
          <div className={styles.cardList}>
            {posts.map((post, index) => {
              console.log("게시글 데이터:", { 
                id: post.id, 
                user_name: post.user_name, 
                user_avatar: post.user_avatar,
                user_id: post.user_id,
                author_id: (post as any).author_id
              });
              return (
              <div
                key={post.id}
                className={`${styles.postCard} ${
                  post.is_pinned ? styles.pinnedCard : ""
                }`}
                onClick={() => handlePostClick(post.id)}
              >
                {/* 작성자 정보 */}
                <div className={styles.cardHeader}>
                  <div className={styles.authorInfo}>
                    <div className={styles.authorAvatar}>
                      {post.user_avatar && post.user_avatar !== 'undefined' && post.user_avatar !== null ? (
                        <>
                          <img
                            src={post.user_avatar.startsWith('http') ? post.user_avatar : `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/${post.user_avatar}`}
                            alt={post.user_name}
                            className={styles.avatarImage}
                            onError={(e) => {
                              console.log("이미지 로드 실패:", post.user_avatar);
                              const target = e.target as HTMLImageElement;
                              target.style.display = 'none';
                              const placeholder = target.nextElementSibling as HTMLElement;
                              if (placeholder) placeholder.style.display = 'flex';
                            }}
                          />
                          <div className={styles.avatarPlaceholder} style={{ display: 'none' }}>
                            {post.user_name?.charAt(0) || "U"}
                          </div>
                        </>
                      ) : (
                        <div className={styles.avatarPlaceholder}>
                          {post.user_name?.charAt(0) || "U"}
                        </div>
                      )}
                    </div>
                    <div className={styles.authorDetails}>
                      <div className={styles.authorName}>
                        {post.user_name} {post.user_position}
                        {post.is_pinned && (
                          <span className={styles.pinnedIcon}>
                            <Image
                              src="/images/megaphone.png"
                              alt="중요"
                              width={16}
                              height={16}
                            />
                          </span>
                        )}
                      </div>
                      <div className={styles.postDate}>
                        {new Date(post.created_at).toLocaleDateString("ko-KR", {
                          year: "numeric",
                          month: "2-digit",
                          day: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </div>
                    </div>
                  </div>
                  <div className={styles.cardCategory}>
                    {post.is_pinned ? (
                      <span className={styles.pinnedCategory}>
                        <Image
                          src="/images/megaphone.png"
                          alt="중요"
                          width={16}
                          height={16}
                          style={{ marginRight: "4px" }}
                        />
                        중요
                      </span>
                    ) : (
                      "회사알림"
                    )}
                  </div>
                </div>

                {/* 게시글 내용 */}
                <div className={styles.cardContent}>
                  <div className={styles.postPreview}>
                    {post.content.replace(/<[^>]*>/g, "").substring(0, 150)}
                    {post.content.length > 150 && "..."}
                  </div>
                </div>

                {/* 상호작용 영역 */}
                <div className={styles.cardFooter}>
                  <div className={styles.interactionInfo}>
                    <span className={styles.commentInfo}>
                      댓글 {(post as any).comment_count || 0}개
                    </span>
                    <span className={styles.likeInfo}>
                      좋아요 누른 사람 {(post as any).like_count || 0} 명
                    </span>
                  </div>
                  <div className={styles.likeButton}>
                    <Heart className={styles.heartIcon} />
                    <span className={styles.likeCount}>
                      {(post as any).like_count || 0}
                    </span>
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        ) : (
          /* 다른 카테고리 - 테이블 형태 */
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
              {posts.map((post, index) => (
                <tr
                  key={post.id}
                  onClick={() => handlePostClick(post.id)}
                  className={`${styles.postRow} ${
                    post.is_pinned ? styles.notice : ""
                  }`}
                >
                  <td
                    className={`${styles.postCell} ${styles.postCategory} ${
                      post.is_pinned ? styles.notice : styles.regular
                    }`}
                  >
                    {post.is_pinned ? (
                      <span className={styles.pinnedNotice}>
                        <Image
                          src="/images/megaphone.png"
                          alt="중요"
                          width={16}
                          height={16}
                        />
                      </span>
                    ) : post.category === "일반" ? (
                      "일반"
                    ) : post.category === "업무 공지" ? (
                      "업무공지"
                    ) : post.category === "회사 알림" ? (
                      "회사알림"
                    ) : post.category === "공지사항" ? (
                      "공지"
                    ) : (
                      post.category || "자유"
                    )}
                  </td>
                  <td className={`${styles.postCell} ${styles.postTitle}`}>
                    <div className={styles.titleContent}>
                      <span
                        className={post.is_pinned ? styles.noticeTitle : ""}
                      >
                        {post.title}
                      </span>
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
                    <div className={styles.authorName}>
                      {post.user_name} {post.user_position}
                    </div>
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

      {/* 게시판 상세 모달 */}
      <BoardDetailModal
        isOpen={isModalOpen}
        onClose={handleModalClose}
        postId={selectedPostId}
      />
    </div>
  );
}
