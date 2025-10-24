"use client";

import { useAuth } from "@/components/AuthContext";
import { logger } from "@/lib/logger";
import { useRouter, useParams } from "next/navigation";
import { useEffect, useState } from "react";
import Header from "@/components/Navigation";
import "@toast-ui/editor/dist/toastui-editor.css";
import styles from "./page.module.css";
import MarkdownIt from "markdown-it";
import {
  getPostById,
  deletePost,
  deleteAttachment,
  createComment,
  deleteComment,
  updateComment,
  toggleLike,
  getLikeStatus,
} from "@/lib/board";
import { ArrowLeft, Edit, Trash2, Eye, Pin, X, Heart } from "lucide-react";
import { Post, PostAttachment } from "@/types/board";

export default function PostDetailPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const params = useParams();
  const postId = params.id as string;

  const [post, setPost] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isAuthor, setIsAuthor] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [isLiked, setIsLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [liking, setLiking] = useState(false);
  const [commentContent, setCommentContent] = useState("");
  const [submittingComment, setSubmittingComment] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentContent, setEditingCommentContent] = useState("");

  // 마크다운을 HTML로 변환하는 함수
  const convertMarkdownToHtml = (markdown: string): string => {
    try {
      // HTML 태그를 제거하고 마크다운만 남기기
      const cleanMarkdown = markdown
        .replace(/<br\s*\/?>/gi, "\n") // <br> 태그를 줄바꿈으로 변환
        .replace(/<[^>]*>/g, "") // 다른 HTML 태그 제거
        .replace(/\n\s*\n/g, "\n\n"); // 연속된 줄바꿈 정리

      const md = new MarkdownIt({
        html: false, // HTML 태그 비허용 (보안상 안전)
        breaks: true, // 줄바꿈을 <br>로 변환
        linkify: true, // URL을 자동으로 링크로 변환
      });

      const rendered = md.render(cleanMarkdown);
      logger.log("마크다운 변환:", {
        original: markdown,
        cleaned: cleanMarkdown,
        rendered,
      });
      return rendered;
    } catch (error) {
      logger.error("마크다운 변환 오류:", error);
      return markdown; // 변환 실패 시 원본 반환
    }
  };

  // 파일 크기 포맷팅
  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  // 파일 다운로드
  const handleDownloadFile = (attachment: PostAttachment) => {
    // 파일 다운로드 로직
    const link = document.createElement("a");
    link.href = attachment.file_path;
    link.download = attachment.file_name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // 첨부파일 삭제
  const handleDeleteAttachment = async (
    attachmentId: string,
    fileName: string
  ) => {
    if (!confirm(`"${fileName}" 첨부파일을 삭제하시겠습니까?`)) {
      return;
    }

    try {
      const result = await deleteAttachment(attachmentId);

      if (result.success) {
        // 로컬 상태에서 첨부파일 제거
        setPost((prev: any) =>
          prev
            ? {
                ...prev,
                attachments:
                  prev.attachments?.filter(
                    (att: any) => att.id !== attachmentId
                  ) || [],
              }
            : null
        );

        alert("첨부파일이 삭제되었습니다.");
      } else {
        alert(result.error || "첨부파일 삭제에 실패했습니다.");
      }
    } catch (error) {
      logger.error("첨부파일 삭제 오류:", error);
      alert("첨부파일 삭제 중 오류가 발생했습니다.");
    }
  };

  // 댓글 작성 (로그인한 사용자만 가능)
  const handleSubmitComment = async () => {
    // 로그인 상태 확인
    if (!user || isLoading) {
      alert("댓글을 작성하려면 로그인이 필요합니다.");
      return;
    }

    // 로컬 스토리지에서 직접 세션 확인
    const sessionData = localStorage.getItem("nms-user-session");
    const localUser = sessionData ? JSON.parse(sessionData) : null;
    const actualUser = user || localUser;

    // 사용자 ID 상세 정보 출력
    if (actualUser && actualUser.id) {
      // logger.log("사용자 ID 상세:", {
      //   id: actualUser.id,
      //   type: typeof actualUser.id,
      //   length: actualUser.id.length,
      //   isString: typeof actualUser.id === "string",
      //   isValid:
      //     actualUser.id &&
      //     typeof actualUser.id === "string" &&
      //     actualUser.id.length >= 10,
      // });
    }

    // 로그인 상태 재확인
    if (!actualUser || !actualUser.id) {
      alert("로그인 상태를 확인할 수 없습니다. 다시 로그인해주세요.");
      return;
    }

    if (!commentContent.trim()) {
      alert("댓글 내용을 입력해주세요.");
      return;
    }

    try {
      setSubmittingComment(true);
      const result = await createComment(postId, {
        content: commentContent.trim(),
      });

      if (result.success && result.comment) {
        // logger.log("댓글 작성 성공:", result.comment);

        // 댓글 목록에 새 댓글 추가
        setPost((prev: any) =>
          prev
            ? {
                ...prev,
                comments: [...(prev.comments || []), result.comment],
              }
            : null
        );

        // 댓글 입력창 초기화
        setCommentContent("");
        alert("댓글이 작성되었습니다.");

        // 작성 후 댓글 목록 상태 확인
        // logger.log("댓글 작성 후 post 상태:", {
        //   comments: [...(post?.comments || []), result.comment],
        // });
      } else {
        // logger.error("댓글 작성 실패:", result.error);
        alert(result.error || "댓글 작성에 실패했습니다.");
      }
    } catch (error) {
      logger.error("댓글 작성 오류:", error);
      alert("댓글 작성 중 오류가 발생했습니다.");
    } finally {
      setSubmittingComment(false);
    }
  };

  // 댓글 수정 시작
  const handleStartEditComment = (comment: any) => {
    setEditingCommentId(comment.id);
    setEditingCommentContent(comment.content);
  };

  // 댓글 수정 취소
  const handleCancelEditComment = () => {
    setEditingCommentId(null);
    setEditingCommentContent("");
  };

  // 댓글 수정 완료
  const handleUpdateComment = async () => {
    if (!editingCommentContent.trim()) {
      alert("댓글 내용을 입력해주세요.");
      return;
    }

    if (!editingCommentId) {
      alert("수정할 댓글을 찾을 수 없습니다.");
      return;
    }

    try {
      const result = await updateComment(
        editingCommentId,
        editingCommentContent.trim()
      );

      if (result.success && result.comment) {
        // 로컬 상태에서 댓글 업데이트
        setPost((prev: any) =>
          prev
            ? {
                ...prev,
                comments:
                  prev.comments?.map((comment: any) =>
                    comment.id === editingCommentId ? result.comment : comment
                  ) || [],
              }
            : null
        );

        setEditingCommentId(null);
        setEditingCommentContent("");
        alert("댓글이 수정되었습니다.");
      } else {
        alert(result.error || "댓글 수정에 실패했습니다.");
      }
    } catch (error) {
      logger.error("댓글 수정 오류:", error);
      alert("댓글 수정 중 오류가 발생했습니다.");
    }
  };

  // 댓글 삭제
  const handleDeleteComment = async (commentId: string) => {
    if (!confirm("댓글을 삭제하시겠습니까?")) {
      return;
    }

    try {
      const result = await deleteComment(commentId);

      if (result.success) {
        // 로컬 상태에서 댓글 제거
        setPost((prev: any) =>
          prev
            ? {
                ...prev,
                comments:
                  prev.comments?.filter(
                    (comment: any) => comment.id !== commentId
                  ) || [],
              }
            : null
        );

        alert("댓글이 삭제되었습니다.");
      } else {
        alert(result.error || "댓글 삭제에 실패했습니다.");
      }
    } catch (error) {
      logger.error("댓글 삭제 오류:", error);
      alert("댓글 삭제 중 오류가 발생했습니다.");
    }
  };

  // 게시글 조회
  useEffect(() => {
    const fetchPost = async () => {
      if (!postId) return;

      try {
        setLoading(true);
        const postData = await getPostById(postId);

        if (postData) {
          logger.log("게시글 데이터:", postData);
          logger.log("제목:", postData.title);
          logger.log("내용:", postData.content);
          logger.log("작성자 아바타:", (postData as any).user_avatar);
          logger.log("댓글 데이터:", postData.comments);
          logger.log("댓글 상세 정보:", postData.comments?.map((comment: any) => ({
            id: comment.id,
            user_name: comment.user_name,
            user_position: comment.user_position,
            user_avatar: comment.user_avatar
          })));
          setPost(postData);
          // 작성자 여부 확인
          setIsAuthor(user?.id === postData.user_id);

          // 좋아요 상태 조회
          if (user?.id) {
            const likeStatus = await getLikeStatus(postId, user.id);
            setIsLiked(likeStatus.isLiked);
            setLikeCount(likeStatus.likeCount);
          }
        } else {
          alert("게시글을 찾을 수 없습니다.");
          router.push("/board");
        }
      } catch (error) {
        logger.error("게시글 조회 오류:", error);
        alert("게시글을 불러오는 중 오류가 발생했습니다.");
        router.push("/board");
      } finally {
        setLoading(false);
      }
    };

    if (user) {
      fetchPost();
    }
  }, [postId, user, router]);

  // 디버깅: 로그인 상태 확인
  useEffect(() => {
    // 로컬 스토리지에서 직접 세션 확인
    const sessionData = localStorage.getItem("nms-user-session");
    const localUser = sessionData ? JSON.parse(sessionData) : null;

    // logger.log("로그인 상태:", {
    //   user: user ? { id: user.id, email: user.email } : null,
    //   isLoading,
    //   userExists: !!user,
    //   userType: typeof user,
    //   userKeys: user ? Object.keys(user) : [],
    //   localStorageSession: localUser,
    //   localStorageExists: !!localUser,
    // });
  }, [user, isLoading]);

  // 수정 페이지로 이동
  const handleEdit = () => {
    router.push(`/board/${postId}/edit`);
  };

  // 삭제
  const handleDelete = async () => {
    if (!confirm("정말로 이 게시글을 삭제하시겠습니까?")) {
      return;
    }

    try {
      setDeleting(true);

      // 삭제 API 호출 (board.ts에 추가 필요)
      const result = await deletePost(postId);

      if (result.success) {
        alert("게시글이 삭제되었습니다.");
        router.push("/board");
      } else {
        alert(result.error || "게시글 삭제에 실패했습니다.");
      }
    } catch (error) {
      logger.error("게시글 삭제 오류:", error);
      alert("게시글 삭제 중 오류가 발생했습니다.");
    } finally {
      setDeleting(false);
    }
  };

  // 뒤로 가기
  const handleBack = () => {
    router.push("/board");
  };

  // URL 복사
  const handleCopyUrl = async () => {
    try {
      const currentUrl = window.location.href;
      await navigator.clipboard.writeText(currentUrl);
      alert("URL이 클립보드에 복사되었습니다.");
    } catch (error) {
      logger.error("URL 복사 실패:", error);
      alert("URL 복사에 실패했습니다.");
    }
  };

  // 좋아요 토글 핸들러
  const handleToggleLike = async () => {
    if (!user?.id || liking) return;

    logger.log("좋아요 버튼 클릭:", { userId: user.id, postId, liking });
    setLiking(true);
    try {
      const result = await toggleLike(postId, user.id);
      if (result.success) {
        setIsLiked(result.isLiked);
        setLikeCount(result.likeCount);
      } else {
        logger.error("좋아요 처리 실패:", result.error);
        alert(result.error || "좋아요 처리에 실패했습니다.");
      }
    } catch (error) {
      logger.error("좋아요 토글 중 오류:", error);
      alert("좋아요 처리 중 오류가 발생했습니다.");
    } finally {
      setLiking(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">인증 상태 확인 중...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    router.push("/auth/login");
    return null;
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">게시글을 불러오는 중...</p>
        </div>
      </div>
    );
  }

  if (!post) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-gray-600">게시글을 찾을 수 없습니다.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Header />

      <div className={styles.container}>
        {/* 헤더 */}
        <div className={styles.header}>
          <div className={styles.headerButtons}>
            {isAuthor && (
              <>
                <button onClick={handleEdit} className={styles.actionButton}>
                  수정
                </button>
                <button onClick={handleDelete} className={styles.actionButton}>
                  삭제
                </button>
              </>
            )}

            <button onClick={handleBack} className={styles.actionButton}>
              목록
            </button>
          </div>
        </div>

        {/* 게시글 내용 */}
        <div className={styles.postCard}>
          {/* 게시글 헤더 */}
          <div className={styles.postHeader}>
            <div className={styles.category}>{post.category} &gt;</div>
            <h2 className={styles.postTitle}>{post.title}</h2>
            <div className={styles.authorInfo}>
              <div className={styles.avatar}>
                {post.user_avatar ? (
                  <img
                    src={post.user_avatar}
                    alt={post.user_name}
                    className="w-full h-full rounded-full object-cover"
                  />
                ) : (
                  post.user_name?.charAt(0) || "U"
                )}
              </div>
              <div className={styles.authorDetails}>
                <span className={styles.authorName}>{post.user_name}</span>
                <span className={styles.authorPosition}>{post.user_position}</span>
              </div>
            </div>
            <div className={styles.authorSection}>
              <div className={styles.postMeta}>
                <span>
                  {new Date(post.created_at).toLocaleDateString("ko-KR", {
                    year: "numeric",
                    month: "2-digit",
                    day: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
              <span className={styles.postMeta}>조회 : {post.view_count}</span>
            </div>
          </div>

          {/* 게시글 본문 */}
          <div className={styles.postContent}>
            <div className={`prose max-w-none ${styles.toastuiEditorContents}`}>
              <div
                className="text-gray-800 leading-relaxed"
                dangerouslySetInnerHTML={{
                  __html: convertMarkdownToHtml(post.content),
                }}
              />
            </div>
          </div>

          {/* 첨부파일 섹션 (댓글 바로 위) */}
          {post.attachments && post.attachments.length > 0 && (
            <div className={styles.attachmentSection}>
              <div className={styles.attachmentSectionTitle}>첨부파일</div>
              {post.attachments.map((attachment: any, index: number) => (
                <div key={index} className={styles.attachmentItem}>
                  <div className={styles.attachmentInfo}>
                    <div className={styles.attachmentIcon}>📁</div>
                    <div className={styles.attachmentDetails}>
                      <div className={styles.attachmentName}>
                        {attachment.file_name}
                      </div>
                      <div className={styles.attachmentSize}>
                        {formatFileSize(attachment.file_size)}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => handleDownloadFile(attachment)}
                    className={styles.downloadButton}
                  >
                    ⬇️ 다운로드
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* 댓글 섹션 */}
          <div className={styles.commentSection}>
            {/* 댓글 정렬 */}
            <div className={styles.commentHeader}>
              <div className={styles.commentSort}>
                <span className={styles.sortInactive}>등록순</span>
                <span className={styles.sortActive}>최신순</span>
              </div>
              <div className={styles.postActions}>
                <button
                  onClick={handleToggleLike}
                  disabled={!user || liking}
                  className={`${styles.likeButton} ${
                    isLiked ? styles.liked : ""
                  }`}
                >
                  <Heart
                    className={`w-4 h-4 ${isLiked ? "fill-current" : ""}`}
                  />
                  <span className={styles.likeCountNumber}>{likeCount}</span>
                </button>
                <div className={styles.commentCount}>
                  <img
                    src="/images/chat.png"
                    alt="댓글"
                    className={styles.commentIcon}
                  />
                  <span>
                    댓글{" "}
                    <span className={styles.commentCountNumber}>
                      {post.comments?.length || 0}
                    </span>
                  </span>
                </div>
                <span className={styles.urlCopy} onClick={handleCopyUrl}>
                  URL 복사
                </span>
              </div>
            </div>

            {/* 댓글 목록 */}
            <div>
              {post.comments && post.comments.length > 0 ? (
                post.comments.map((comment: any) => (
                  <div key={comment.id} className={styles.commentItem}>
                    <div className={styles.commentMainContent}>
                      {/* 아바타만 왼쪽에 */}
                      <div className={styles.commentAvatar}>
                        {comment.user_avatar ? (
                          <img
                            src={comment.user_avatar}
                            alt={comment.user_name}
                            className="w-full h-full rounded-full object-cover"
                          />
                        ) : (
                          comment.user_name?.charAt(0) || "U"
                        )}
                      </div>

                      {/* 작성자+내용+시간을 오른쪽에 한 묶음으로 */}
                      <div className={styles.commentRightContent}>
                        <div className={styles.commentAuthor}>
                          <span className={styles.commentAuthorName}>
                            {comment.user_name}
                          </span>
                          <span className={styles.commentAuthorTag}>
                            {comment.user_position}
                          </span>
                        </div>

                        {/* 댓글 내용 */}
                        <div className={styles.commentContentWrapper}>
                          {editingCommentId === comment.id ? (
                            <textarea
                              value={editingCommentContent}
                              onChange={(e) =>
                                setEditingCommentContent(e.target.value)
                              }
                              className={styles.commentInputField}
                              rows={3}
                            />
                          ) : (
                            <div className={styles.commentContent}>
                              {comment.content}
                            </div>
                          )}
                        </div>

                        <div className={styles.commentMeta}>
                          <span>
                            {new Date(comment.created_at).toLocaleDateString(
                              "ko-KR",
                              {
                                year: "numeric",
                                month: "2-digit",
                                day: "2-digit",
                                hour: "2-digit",
                                minute: "2-digit",
                              }
                            )}
                          </span>
                          <div className={styles.commentActions}>
                            {/* 본인 댓글일 때만 수정/삭제 버튼 표시 */}
                            {user?.id === comment.user_id && (
                              <>
                                {editingCommentId === comment.id ? (
                                  <>
                                    <button
                                      onClick={handleUpdateComment}
                                      className={styles.commentAction}
                                    >
                                      완료
                                    </button>
                                    <button
                                      onClick={handleCancelEditComment}
                                      className={styles.commentAction}
                                    >
                                      취소
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      onClick={() =>
                                        handleStartEditComment(comment)
                                      }
                                      className={styles.commentAction}
                                    >
                                      수정
                                    </button>
                                    <button
                                      onClick={() =>
                                        handleDeleteComment(comment.id)
                                      }
                                      className={styles.commentAction}
                                    >
                                      삭제
                                    </button>
                                  </>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-8 text-gray-500 text-sm">
                  아직 댓글이 없습니다.
                  <br />
                  <span className="text-xs text-blue-500">
                    (첫 번째 댓글을 작성해보세요!)
                  </span>
                </div>
              )}
            </div>

            {/* 댓글 작성 폼 */}
            {user && !isLoading ? (
              <div className={styles.commentInputSection}>
                <div className={styles.commentInputHeader}>
                  <div className={styles.commentInputAvatar}>
                    {user.avatar ? (
                      <img
                        src={user.avatar}
                        alt={user.name}
                        className="w-full h-full rounded-full object-cover"
                      />
                    ) : (
                      user.name?.charAt(0) || "U"
                    )}
                  </div>
                  <span className={styles.commentInputName}>{user.name}</span>
                </div>
                <textarea
                  value={commentContent}
                  onChange={(e) => setCommentContent(e.target.value)}
                  placeholder="댓글을 남겨보세요"
                  className={styles.commentInputField}
                  rows={3}
                  disabled={submittingComment}
                />
                <div className={styles.commentInputFooter}>
                  <button
                    onClick={handleSubmitComment}
                    disabled={!commentContent.trim() || submittingComment}
                    className={`${styles.commentSubmitButton} ${
                      commentContent.trim() ? styles.active : ""
                    }`}
                  >
                    등록
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-center py-4 text-gray-500 text-sm">
                댓글을 작성하려면 로그인해주세요.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
