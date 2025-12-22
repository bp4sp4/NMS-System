"use client";

import { useState, useRef, useEffect } from "react";
import { usePathname } from "next/navigation";
import { X, Send, Minimize2, Maximize2 } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import styles from "./ChatBot.module.css";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
}

export default function ChatBot() {
  const pathname = usePathname();
  const { user } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const initialMessage: Message = {
    id: "1",
    role: "assistant",
    content: `안녕하세요! **에듀바이저스 어시스턴트**입니다. 👋

NMS System의 모든 기능에 대해 도와드릴 수 있습니다. 아래와 같은 질문들을 해보세요:

📝 **전자결재** 방법
💰 **매출등록** 방법
👥 **고객등록** 방법
📋 **업무보드** 사용법
📢 **게시판** 작성 방법
🏆 **순위** 확인 방법
🤝 **회의실** 예약 방법
👤 **프로필** 수정 방법
🤝 **업무협조** 요청 방법
💬 **상담** 등록 방법
👤 **가망고객** 등록 방법
👤 **신입 권한** 확인

어떤 기능에 대해 궁금하신가요?`,
    timestamp: new Date(),
  };
  const [messages, setMessages] = useState<Message[]>([initialMessage]);
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // 메시지 추가 시 스크롤
  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages]);

  // 채팅창 열릴 때 입력창 포커스
  useEffect(() => {
    if (isOpen && !isMinimized && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen, isMinimized]);

  // 챗봇이 열릴 때 최근 대화 불러오기
  useEffect(() => {
    const loadRecentConversation = async () => {
      if (!isOpen || !user?.id) {
        // 사용자가 없으면 초기 메시지만 표시
        if (!user?.id) {
          setMessages([initialMessage]);
          setConversationId(null);
        }
        return;
      }

      try {
        setIsLoadingHistory(true);
        const response = await fetch("/api/chat/conversations", {
          credentials: 'include', // 쿠키 포함
        });
        
        if (response.ok) {
          const data = await response.json();
          const conversations = data.conversations || [];
          
          console.log("불러온 대화 목록:", conversations);
          
          // 가장 최근 대화 불러오기
          if (conversations.length > 0) {
            const recentConv = conversations[0];
            console.log("최근 대화 ID:", recentConv.id);
            
            const messagesResponse = await fetch(`/api/chat/conversations/${recentConv.id}`, {
              credentials: 'include', // 쿠키 포함
            });
            
            if (messagesResponse.ok) {
              const messagesData = await messagesResponse.json();
              const loadedMessages = messagesData.messages || [];
              
              console.log("불러온 메시지 수:", loadedMessages.length);
              
              if (loadedMessages.length > 0) {
                // 메시지를 Message 형식으로 변환
                const formattedMessages: Message[] = loadedMessages.map((msg: any) => ({
                  id: msg.id,
                  role: msg.role as "user" | "assistant",
                  content: msg.content,
                  timestamp: new Date(msg.created_at),
                }));
                
                console.log("포맷된 메시지:", formattedMessages);
                setMessages(formattedMessages);
                setConversationId(recentConv.id);
                return; // 최근 대화를 불러왔으면 여기서 종료
              } else {
                console.log("메시지가 없습니다.");
              }
            } else {
              const errorData = await messagesResponse.json().catch(() => ({}));
              console.error("메시지 불러오기 실패:", errorData);
            }
          } else {
            console.log("저장된 대화가 없습니다.");
          }
        } else {
          const errorData = await response.json().catch(() => ({}));
          console.error("대화 목록 불러오기 실패:", errorData);
        }
        
        // 최근 대화가 없으면 초기 메시지 표시
        setMessages([initialMessage]);
        setConversationId(null);
      } catch (error) {
        console.error("대화 이력 불러오기 오류:", error);
        // 오류가 나면 초기 메시지 표시
        setMessages([initialMessage]);
        setConversationId(null);
      } finally {
        setIsLoadingHistory(false);
      }
    };
 
    if (isOpen && !isMinimized) {
      loadRecentConversation();
    }
  }, [isOpen, user?.id]);

  // 로그인 페이지에서는 챗봇 숨기기
  if (pathname?.startsWith("/auth/login")) {
    return null;
  }

  const handleSendMessage = async () => {
    if (!inputValue.trim() || isLoading) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: "user",
      content: inputValue.trim(),
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputValue("");
    setIsLoading(true);

    try {
      // 쿠키 명시적으로 설정 (다른 API와 동일한 방식)
      if (user?.id) {
        document.cookie = `userId=${encodeURIComponent(user.id)}; path=/; max-age=3600; sameSite=Lax`;
      }

      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: 'include', // 쿠키 포함
        body: JSON.stringify({
          messages: [...messages, userMessage].map((msg) => ({
            role: msg.role,
            content: msg.content,
          })),
          conversationId: conversationId || undefined,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        
        // 할당량 초과 에러 처리
        if (response.status === 429 || errorData.code === "quota_exceeded") {
          throw new Error(errorData.error || "무료 할당량을 초과했습니다. 잠시 후 다시 시도해주세요.");
        }
        
        throw new Error(errorData.error || "응답을 받을 수 없습니다.");
      }

      const data = await response.json();
      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: data.message || "죄송합니다. 응답을 생성할 수 없습니다.",
        timestamp: new Date(),
      };

      setMessages((prev) => [...prev, assistantMessage]);
      
      // conversationId 업데이트 (새 대화인 경우)
      if (data.conversationId && !conversationId) {
        setConversationId(data.conversationId);
      }
    } catch (error: any) {
      console.error("챗봇 오류:", error);
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: error.message || "죄송합니다. 일시적인 오류가 발생했습니다. 잠시 후 다시 시도해주세요.",
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const toggleChat = () => {
    setIsOpen(!isOpen);
    if (!isOpen) {
      setIsMinimized(false);
    }
  };

  // 새 대화 시작
  const startNewConversation = () => {
    setMessages([
      {
        id: "1",
        role: "assistant",
        content: `안녕하세요! **에듀바이저스 어시스턴트**입니다. 👋

NMS System의 모든 기능에 대해 도와드릴 수 있습니다. 아래와 같은 질문들을 해보세요:

📝 **전자결재** 방법
💰 **매출등록** 방법
👥 **고객등록** 방법
📋 **업무보드** 사용법
📢 **게시판** 작성 방법
🏆 **순위** 확인 방법
🤝 **회의실** 예약 방법
👤 **프로필** 수정 방법
🤝 **업무협조** 요청 방법
💬 **상담** 등록 방법
👤 **가망고객** 등록 방법
👤 **신입 권한** 확인

어떤 기능에 대해 궁금하신가요?`,
        timestamp: new Date(),
      },
    ]);
    setConversationId(null);
  };

  const formatTime = (date: Date) => {
    return date.toLocaleTimeString("ko-KR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <>
      {/* 챗봇 토글 버튼 */}
      <button
        className={`${styles.chatToggleButton} ${isOpen ? styles.hidden : ""}`}
        onClick={toggleChat}
        aria-label="챗봇 열기"
      >
        <div className={styles.chatBotIcon}>
          {/* 챗봇 로고 이미지를 넣으려면 아래 주석을 해제하고 이미지 경로를 설정하세요 */}
          {/* <img src="/path/to/your/chatbot-logo.png" alt="챗봇" /> */}
          {/* 임시 아이콘 (로고 이미지가 있으면 위의 img 태그를 사용하세요) */}
     <img src="/images/symbol.png" alt="edvuosrs_symbol" />
        </div>
      </button>

      {/* 챗봇 창 */}
      {isOpen && (
        <div className={`${styles.chatContainer} ${isMinimized ? styles.minimized : ""}`}>
          {/* 헤더 */}
          <div className={styles.chatHeader}>
            <div className={styles.chatHeaderLeft}>
              <div className={styles.chatBotIconSmall}>
                <img src="/images/symbol.png" alt="edvuosrs_symbol" />
              </div>
              <div>
                <h3 className={styles.chatTitle}>에듀바이저스 어시스턴트</h3>
                <p className={styles.chatSubtitle}>무엇을 도와드릴까요?</p>
              </div>
            </div>
            <div className={styles.chatHeaderActions}>
              {messages.length > 1 && (
                <button
                  className={styles.headerButton}
                  onClick={startNewConversation}
                  aria-label="새 대화 시작"
                  title="새 대화 시작"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M3 12h18M3 6h18M3 18h18" />
                  </svg>
                </button>
              )}
              <button
                className={styles.headerButton}
                onClick={() => setIsMinimized(!isMinimized)}
                aria-label={isMinimized ? "최대화" : "최소화"}
              >
                {isMinimized ? <Maximize2 size={18} /> : <Minimize2 size={18} />}
              </button>
              <button
                className={styles.headerButton}
                onClick={toggleChat}
                aria-label="챗봇 닫기"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* 메시지 영역 */}
          {!isMinimized && (
            <>
              <div className={styles.messagesContainer}>
                {messages.map((message) => (
                  <div
                    key={message.id}
                    className={`${styles.message} ${
                      message.role === "user" ? styles.userMessage : styles.assistantMessage
                    }`}
                  >
                    <div className={styles.messageContent}>
                      <p dangerouslySetInnerHTML={{ 
                        __html: message.content
                          .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
                          .replace(/\*(.*?)\*/g, '<em>$1</em>')
                          .replace(/\n/g, '<br />')
                      }} />
                      <span className={styles.messageTime}>
                        {formatTime(message.timestamp)}
                      </span>
                    </div>
                  </div>
                ))}
                {isLoading && (
                  <div className={`${styles.message} ${styles.assistantMessage}`}>
                    <div className={styles.messageContent}>
                      <div className={styles.typingIndicator}>
                        <span></span>
                        <span></span>
                        <span></span>
                      </div>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* 입력 영역 */}
              <div className={styles.inputContainer}>
                <input
                  ref={inputRef}
                  type="text"
                  className={styles.messageInput}
                  placeholder="메시지를 입력하세요..."
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyPress={handleKeyPress}
                  disabled={isLoading}
                />
                <button
                  className={styles.sendButton}
                  onClick={handleSendMessage}
                  disabled={!inputValue.trim() || isLoading}
                  aria-label="메시지 전송"
                >
                  <Send size={18} />
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
