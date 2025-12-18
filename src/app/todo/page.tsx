"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/components/AuthContext";
import { useRouter } from "next/navigation";
import Header from "@/components/Navigation";
import { ThemeWrapper } from "@/components/ThemeWrapper";
import { logger } from "@/lib/logger";
import { Plus, X, MoreVertical, Calendar, Tag } from "lucide-react";
import styles from "./page.module.css";
import BoardSetupModal from "@/components/todo/BoardSetupModal";
import CardDetailModal from "@/components/todo/CardDetailModal";
import { DndContext, DragOverlay, closestCorners, KeyboardSensor, PointerSensor, useSensor, useSensors, useDroppable } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

interface Board {
  id: string;
  name: string;
  user_id: string;
  background_type: 'image' | 'color';
  background_value: string;
  custom_columns?: Array<{ id: string; label: string; position: number }>;
  created_at: string;
  updated_at: string;
}

interface Label {
  id: string;
  name: string;
  color: string;
}

interface Card {
  id: string;
  board_id: string;
  title: string;
  description: string | null;
  status: string; // 'todo' | 'doing' | 'done' | custom column id
  position: number;
  created_at: string;
  updated_at: string;
  cover_image?: string | null;
  attachments?: Array<{ id: string; file_name: string; file_url: string; file_size: number; mime_type: string }>;
  labels?: Label[];
}

const DEFAULT_COLUMNS = [
  { id: 'todo', label: 'TO DO', position: 0 },
  { id: 'doing', label: 'Doing', position: 1 },
  { id: 'done', label: 'Done', position: 2 }
];

export default function TodoBoardPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  
  const [board, setBoard] = useState<Board | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [loading, setLoading] = useState(true);
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [showCardModal, setShowCardModal] = useState(false);
  const [selectedCard, setSelectedCard] = useState<Card | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isAddingCard, setIsAddingCard] = useState<string | null>(null);
  const [newCardTitle, setNewCardTitle] = useState("");
  const [showAddListModal, setShowAddListModal] = useState(false);
  const [newListName, setNewListName] = useState("");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [showCalendar, setShowCalendar] = useState(false);
  const [calendarDate, setCalendarDate] = useState(new Date());
  const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
  const driverRef = useRef<any>(null);
  const exampleCardIdRef = useRef<string | null>(null);
  const calendarRef = useRef<HTMLDivElement>(null);

  // 달력 외부 클릭 시 닫기
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (calendarRef.current && !calendarRef.current.contains(event.target as Node)) {
        setShowCalendar(false);
      }
    };

    if (showCalendar) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => {
        document.removeEventListener('mousedown', handleClickOutside);
      };
    }
  }, [showCalendar]);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const loadBoard = useCallback(async () => {
    if (!user) return;
    
    try {
      setLoading(true);
      
      // 쿠키 설정
      document.cookie = `userId=${encodeURIComponent(user.id)}; path=/; max-age=3600`;
      
      // 보드 조회
      const boardResponse = await fetch('/api/todo/board');
      if (!boardResponse.ok) {
        if (boardResponse.status === 404) {
          setShowSetupModal(true);
          setLoading(false);
          return;
        }
        throw new Error('보드 조회 실패');
      }

      const { board: boardData } = await boardResponse.json();

      // 보드가 없으면 초기 설정 모달 표시
      if (!boardData) {
        setShowSetupModal(true);
        setLoading(false);
        return;
      }

      setBoard(boardData);

      // 카드 조회
      const cardsResponse = await fetch(`/api/todo/cards?board_id=${boardData.id}`);
      if (!cardsResponse.ok) throw new Error('카드 조회 실패');

      const { cards: cardsData } = await cardsResponse.json();
      setCards(cardsData || []);
    } catch (error) {
      logger.error('보드 로드 오류:', error);
    } finally {
      setLoading(false);
    }
  }, [user]);

  // Driver.js 가이드 초기화
  useEffect(() => {
    if (!board || loading) return;

    // 로컬 스토리지에서 가이드 완료 여부 확인
    const hasSeenGuide = localStorage.getItem('todo-board-guide-seen');
    if (hasSeenGuide) return;

    // 약간의 지연 후 가이드 시작 (DOM 렌더링 완료 대기)
    const timer = setTimeout(async () => {
      try {
        // 카드가 있는지 확인
        let hasCards = cards.length > 0;
        let exampleCardId: string | null = null;
        
        // 카드가 없으면 예시 카드 생성
        if (!hasCards && board) {
          try {
            document.cookie = `userId=${encodeURIComponent(user!.id)}; path=/; max-age=3600`;
            const response = await fetch('/api/todo/cards', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                board_id: board.id,
                title: '예시 카드',
                description: '이 카드는 가이드를 위해 자동으로 생성되었습니다.',
                status: 'todo',
                position: 0,
              }),
            });

            if (response.ok) {
              const { card: newCard } = await response.json();
              exampleCardId = newCard.id;
              exampleCardIdRef.current = newCard.id;
              // 카드 목록 새로고침
              await loadBoard();
              hasCards = true;
              // DOM 업데이트 대기
              await new Promise(resolve => setTimeout(resolve, 300));
            }
          } catch (error) {
            logger.error('예시 카드 생성 오류:', error);
          }
        }
        // CSS 동적 로드 (link 태그로 추가) - 더 확실한 방법
        const existingLink = document.querySelector('link[href*="driver.css"]');
        if (!existingLink) {
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.type = 'text/css';
          link.href = 'https://cdn.jsdelivr.net/npm/driver.js@1.4.0/dist/driver.css';
          link.crossOrigin = 'anonymous';
          
          // CSS 로드 완료 대기
          await new Promise<void>((resolve) => {
            let resolved = false;
            const resolveOnce = () => {
              if (!resolved) {
                resolved = true;
                resolve();
              }
            };
            
            link.onload = () => {
              logger.log('Driver.js CSS 로드 성공');
              resolveOnce();
            };
            link.onerror = () => {
              logger.log('Driver.js CSS 로드 실패, 계속 진행');
              resolveOnce();
            };
            
            document.head.appendChild(link);
            
            // 타임아웃 설정 (2초)
            setTimeout(() => {
              if (!resolved) {
                logger.log('Driver.js CSS 로드 타임아웃, 계속 진행');
                resolveOnce();
              }
            }, 2000);
          });
          
          // 추가 대기 시간 (CSS 적용 대기)
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        
        // 호버 효과를 위한 커스텀 스타일 추가
        const styleId = 'driver-hover-effect';
        if (!document.getElementById(styleId)) {
          const style = document.createElement('style');
          style.id = styleId;
          style.textContent = `
            /* Driver.js 호버 효과 스타일 */
            .driver-highlighted-element {
              transition: all 0.3s ease !important;
              transform: scale(1.02) !important;
              box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.3), 0 8px 24px rgba(0, 0, 0, 0.4) !important;
              z-index: 1000 !important;
              position: relative !important;
            }
            
            .driver-highlighted-element:hover {
              transform: scale(1.03) !important;
              box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.5), 0 12px 32px rgba(0, 0, 0, 0.5) !important;
            }
            
            .driver-overlay {
              background: rgba(0, 0, 0, 0.1) !important;
              
            }
            
            .driver-popover {
              border-radius: 0.75rem !important;
              box-shadow: 0 20px 40px rgba(0, 0, 0, 0.3) !important;
              animation: fadeInScale 0.3s ease !important;
            }
            
            @keyframes fadeInScale {
              from {
                opacity: 0;
                transform: scale(0.95);
              }
              to {
                opacity: 1;
                transform: scale(1);
              }
            }
          `;
          document.head.appendChild(style);
        }
        
        const { driver } = await import('driver.js');
        
        // 가이드 단계 정의 (카드가 있을 때만 카드 설명 포함)
        const guideSteps: any[] = [
          {
            element: `[data-driver="board-title"]`,
            popover: {
              title: '업무보드',
              description: '여기서 프로젝트와 작업을 관리할 수 있습니다. 보드 이름을 확인하세요.',
              side: 'bottom',
              align: 'start'
            }
          },
          {
            element: `[data-driver="settings-btn"]`,
            popover: {
              title: '보드 설정',
              description: '이 버튼을 클릭하면 보드 이름과 배경을 변경할 수 있습니다.',
              side: 'left',
              align: 'start'
            }
          },
          {
            element: `[data-driver="column"]:first-child`,
            popover: {
              title: '컬럼',
              description: '작업을 상태별로 구분하여 관리합니다. 카드를 드래그하여 다른 컬럼으로 이동할 수 있습니다.',
              side: 'right',
              align: 'start'
            }
          }
        ];

        // 카드가 있을 때만 카드 설명 단계 추가
        if (hasCards) {
          guideSteps.push({
            element: `[data-driver="card"]`,
            popover: {
              title: '카드',
              description: '카드를 클릭하면 상세 내용을 확인하고 수정할 수 있습니다. 카드 오른쪽 상단을 호버시 드래그 핸들(⋮)을 잡고 드래그하면 다른 컬럼으로 이동할 수 있습니다.',
              side: 'right',
              align: 'start'
            }
          });
        }

        guideSteps.push(
          {
            element: `[data-driver="add-card"]`,
            popover: {
              title: '카드 추가',
              description: '이 버튼을 클릭하여 새로운 작업 카드를 추가할 수 있습니다.',
              side: 'top',
              align: 'start'
            }
          },
          {
            element: `[data-driver="add-list"]`,
            popover: {
              title: '리스트 추가',
              description: '새로운 컬럼(리스트)을 추가하여 작업을 더 세분화하여 관리할 수 있습니다.',
              side: 'left',
              align: 'start'
            }
          }
        );
        
        const driverObj: any = driver({
          showProgress: true,
          showButtons: ['next', 'previous', 'close'],
          allowClose: true,
          highlightClass: 'driver-hover-highlight',
          popoverClass: 'driver-hover-popover',
          steps: guideSteps,
          onDestroyStarted: () => {
            localStorage.setItem('todo-board-guide-seen', 'true');
            // 예시 카드 삭제
            if (exampleCardIdRef.current) {
              fetch(`/api/todo/cards?id=${exampleCardIdRef.current}`, {
                method: 'DELETE',
              }).catch(err => logger.error('예시 카드 삭제 오류:', err));
              exampleCardIdRef.current = null;
            }
          },
          onDestroyed: () => {
            localStorage.setItem('todo-board-guide-seen', 'true');
            driverRef.current = null;
            // 예시 카드 삭제
            if (exampleCardIdRef.current) {
              fetch(`/api/todo/cards?id=${exampleCardIdRef.current}`, {
                method: 'DELETE',
              }).catch(err => logger.error('예시 카드 삭제 오류:', err));
              exampleCardIdRef.current = null;
            }
          },
          onNextClick: (element: any, step: any, context: any) => {
            // 마지막 단계인지 확인
            if (context.driver.isLastStep()) {
              // 마지막 단계에서 Done 버튼 클릭 시
              localStorage.setItem('todo-board-guide-seen', 'true');
              context.driver.destroy();
              driverRef.current = null;
            } else {
              // 다음 단계로 이동
              context.driver.moveNext();
            }
          }
        });

        driverRef.current = driverObj;
        driverObj.drive();
      } catch (error) {
        logger.error('Driver.js 로드 실패:', error);
      }
    }, 500);

    return () => {
      clearTimeout(timer);
      if (driverRef.current) {
        driverRef.current.destroy();
      }
    };
  }, [board, loading, cards]);

  useEffect(() => {
    if (!user && !isLoading) {
      router.push("/auth/login");
    } else if (user) {
      loadBoard();
    }
  }, [user, isLoading, router, loadBoard]);

  const handleSetupComplete = async (setupData: {
    name: string;
    backgroundType: 'image' | 'color';
    backgroundValue: string;
  }) => {
    if (!user) return;

    try {
      // 쿠키 설정
      document.cookie = `userId=${encodeURIComponent(user.id)}; path=/; max-age=3600`;
      
      const response = await fetch('/api/todo/board', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: setupData.name,
          background_type: setupData.backgroundType,
          background_value: setupData.backgroundValue,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || '보드 생성 실패');
      }

      const { board: newBoard } = await response.json();
      setBoard(newBoard);
      setShowSetupModal(false);
    } catch (error) {
      logger.error('보드 생성 오류:', error);
      alert('보드 생성에 실패했습니다.');
    }
  };

  const handleAddCard = async (status: string) => {
    if (!board || !newCardTitle.trim() || !user) return;

    try {
      const maxPosition = cards
        .filter(c => c.status === status)
        .reduce((max, card) => Math.max(max, card.position), -1);

      document.cookie = `userId=${encodeURIComponent(user.id)}; path=/; max-age=3600`;

      const response = await fetch('/api/todo/cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          board_id: board.id,
          title: newCardTitle.trim(),
          status,
          position: maxPosition + 1,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || '카드 추가 실패');
      }

      const { card } = await response.json();
      setCards([...cards, card]);
      setNewCardTitle("");
      setIsAddingCard(null);
    } catch (error) {
      logger.error('카드 추가 오류:', error);
      alert('카드 추가에 실패했습니다.');
    }
  };

  const handleCardClick = (card: Card) => {
    setSelectedCard(card);
    setShowCardModal(true);
  };

  const handleCardUpdate = (updatedCard: Card) => {
    setCards(cards.map(c => c.id === updatedCard.id ? updatedCard : c));
  };

  const handleCardDelete = (cardId: string) => {
    setCards(cards.filter(c => c.id !== cardId));
  };

  const handleDragStart = (event: any) => {
    setActiveId(event.active.id);
  };

  const handleDragEnd = async (event: any) => {
    const { active, over } = event;
    setActiveId(null);

    if (!over || !board || !user) return;

    const activeCard = cards.find(c => c.id === active.id);
    if (!activeCard) return;

                // over.id가 컬럼 ID인지 카드 ID인지 확인
                const allColumnIds = getAllColumns().map(c => c.id);
                const isColumn = allColumnIds.includes(over.id as string);
                const newStatus = isColumn ? (over.id as string) :
                  (cards.find(c => c.id === over.id)?.status || activeCard.status);
    
    // 같은 컬럼 내에서 이동 (카드 위에 드롭)
    if (activeCard.status === newStatus && !isColumn) {
      // 같은 상태의 카드들만 가져와서 정렬
      const statusCards = cards.filter(c => c.status === newStatus).sort((a, b) => a.position - b.position);
      const oldIndex = statusCards.findIndex(c => c.id === active.id);
      const newIndex = statusCards.findIndex(c => c.id === over.id);
      
      if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
        const reorderedStatusCards = arrayMove(statusCards, oldIndex, newIndex);
        
        // 새로운 position 할당
        const updatedStatusCards = reorderedStatusCards.map((card, index) => ({
          ...card,
          position: index,
        }));
        
        // 전체 카드 목록 업데이트
        const otherCards = cards.filter(c => c.status !== newStatus);
        const updatedAllCards = [...otherCards, ...updatedStatusCards];
        setCards(updatedAllCards);
        
        try {
          document.cookie = `userId=${encodeURIComponent(user.id)}; path=/; max-age=3600`;
          
          // 모든 카드의 position 업데이트
          await Promise.all(updatedStatusCards.map((card) => 
            fetch('/api/todo/cards', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                id: card.id,
                position: card.position,
              }),
            })
          ));
          
          // 업데이트 완료 후 최신 데이터 다시 불러오기
          await loadBoard();
        } catch (error) {
          logger.error('카드 위치 업데이트 오류:', error);
          loadBoard(); // 롤백
        }
      }
    } else if (activeCard.status !== newStatus) {
      // 다른 컬럼으로 이동
      const targetCards = cards.filter(c => c.status === newStatus && c.id !== active.id);
      const maxPosition = targetCards.reduce((max, card) => Math.max(max, card.position), -1);
      
      // 상태에 따른 라벨 매핑
      const getStatusLabel = (cardStatus: string) => {
        const statusMap: { [key: string]: { name: string; color: string } } = {
          todo: { name: "예정", color: "#ef4444" }, // 빨간색
          doing: { name: "진행중", color: "#f59e0b" }, // 노란색
          done: { name: "완료", color: "#10b981" }, // 초록색
        };
        return statusMap[cardStatus] || null;
      };

      // 기존 라벨에서 상태 라벨 제거 ("예정", "진행중", "완료")
      const statusLabelNames = ["예정", "진행중", "완료"];
      const existingLabels = activeCard.labels || [];
      const otherLabels = existingLabels.filter((label: Label) => !statusLabelNames.includes(label.name));
      
      // 새로운 상태 라벨 추가 (기본 상태만: todo, doing, done)
      let updatedLabels = [...otherLabels];
      if (newStatus === 'todo' || newStatus === 'doing' || newStatus === 'done') {
        const newStatusLabel = getStatusLabel(newStatus);
        if (newStatusLabel) {
          updatedLabels = [
            ...otherLabels,
            {
              id: `status-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
              name: newStatusLabel.name,
              color: newStatusLabel.color,
            },
          ];
        }
      }
      
      const updatedCard = {
        ...activeCard,
        status: newStatus,
        position: maxPosition + 1,
        labels: updatedLabels,
      };

      setCards(cards.map(c => c.id === active.id ? updatedCard : c));

      try {
        document.cookie = `userId=${encodeURIComponent(user.id)}; path=/; max-age=3600`;

        const response = await fetch('/api/todo/cards', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: active.id,
            status: newStatus,
            position: maxPosition + 1,
            labels: updatedLabels,
          }),
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || '카드 이동 실패');
        }
      } catch (error) {
        logger.error('카드 이동 오류:', error);
        loadBoard(); // 롤백
      }
    }
  };

  const getCardsByStatus = (status: string) => {
    let filteredCards = cards.filter(c => c.status === status);
    
    // 날짜 필터가 선택된 경우 해당 날짜의 카드만 표시
    if (selectedDate) {
      filteredCards = filteredCards.filter(card => {
        const cardDateKey = getDateKey(card.created_at);
        return cardDateKey === selectedDate;
      });
    }
    
    // 라벨 필터가 선택된 경우 해당 라벨이 있는 카드만 표시
    if (selectedLabels.length > 0) {
      filteredCards = filteredCards.filter(card => {
        if (!card.labels || card.labels.length === 0) return false;
        return selectedLabels.some(labelId => 
          card.labels!.some(label => label.id === labelId)
        );
      });
    }
    
    return filteredCards.sort((a, b) => a.position - b.position);
  };

  // 모든 라벨 목록 가져오기 (중복 제거: 이름과 색상이 같으면 하나만 표시)
  const getAllLabels = (): Label[] => {
    const labelMap = new Map<string, Label>();
    const seenLabels = new Map<string, Label>(); // 이름+색상 조합으로 중복 확인
    
    cards.forEach(card => {
      if (card.labels) {
        card.labels.forEach(label => {
          // ID로 먼저 확인 (기존 로직)
          if (!labelMap.has(label.id)) {
            // 이름과 색상 조합으로 중복 확인
            const key = `${label.name}|${label.color}`;
            if (!seenLabels.has(key)) {
              labelMap.set(label.id, label);
              seenLabels.set(key, label);
            }
          }
        });
      }
    });
    return Array.from(labelMap.values());
  };

  const handleLabelFilterToggle = (labelId: string) => {
    setSelectedLabels(prev =>
      prev.includes(labelId)
        ? prev.filter(id => id !== labelId)
        : [...prev, labelId]
    );
  };

  // 로컬 타임존 기준으로 날짜 키 생성 (YYYY-MM-DD)
  const getDateKey = (dateString: string): string => {
    const date = new Date(dateString);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // 날짜 레이블을 반환하는 함수
  const getDateLabel = (dateString: string): string => {
    const date = new Date(dateString);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    
    // 로컬 타임존 기준으로 날짜 비교
    const dateStr = getDateKey(dateString);
    const todayStr = getDateKey(today.toISOString());
    const yesterdayStr = getDateKey(yesterday.toISOString());
    
    if (dateStr === todayStr) {
      return '오늘';
    } else if (dateStr === yesterdayStr) {
      return '어제';
    } else {
      return date.toLocaleDateString('ko-KR', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        weekday: 'short'
      });
    }
  };

  // 달력 날짜 클릭 핸들러
  const handleDateSelect = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const dateKey = `${year}-${month}-${day}`;
    setSelectedDate(selectedDate === dateKey ? null : dateKey);
    setShowCalendar(false);
  };

  // 달력 날짜 포맷 (YYYY.MM.DD)
  const formatDate = (date: Date): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}.${month}.${day}`;
  };

  // 달력의 날짜 배열 생성
  const getCalendarDays = () => {
    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startDate = new Date(firstDay);
    startDate.setDate(startDate.getDate() - firstDay.getDay());

    const days: Array<{
      date: Date;
      isCurrentMonth: boolean;
      isToday: boolean;
      isSelected: boolean;
      dateKey: string;
    }> = [];

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayKey = getDateKey(today.toISOString());

    for (let i = 0; i < 42; i++) {
      const date = new Date(startDate);
      date.setDate(startDate.getDate() + i);
      const isCurrentMonth = date.getMonth() === month;
      const dateKey = getDateKey(date.toISOString());
      const isToday = dateKey === todayKey;
      const isSelected = selectedDate === dateKey;

      days.push({
        date,
        isCurrentMonth,
        isToday,
        isSelected,
        dateKey,
      });
    }

    return days;
  };

  // 해당 날짜에 카드가 있는지 확인
  const hasCardsOnDate = (dateKey: string): boolean => {
    return cards.some(card => getDateKey(card.created_at) === dateKey);
  };

  const getAllColumns = () => {
    const defaultCols = DEFAULT_COLUMNS;
    const customCols = board?.custom_columns || [];
    return [...defaultCols, ...customCols].sort((a, b) => a.position - b.position);
  };

  const handleAddList = async () => {
    if (!board || !newListName.trim()) return;

    try {
      const columns = board.custom_columns || [];
      const maxPosition = Math.max(
        ...DEFAULT_COLUMNS.map(c => c.position),
        ...columns.map(c => c.position),
        -1
      );
      
      const newColumn = {
        id: `custom-${Date.now()}`,
        label: newListName.trim(),
        position: maxPosition + 1,
      };

      document.cookie = `userId=${encodeURIComponent(user?.id || '')}; path=/; max-age=3600`;

      const response = await fetch('/api/todo/board', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: board.id,
          custom_columns: [...columns, newColumn],
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || '리스트 추가 실패');
      }

      const { board: updatedBoard } = await response.json();
      setBoard(updatedBoard);
      setNewListName("");
      setShowAddListModal(false);
    } catch (error) {
      logger.error('리스트 추가 오류:', error);
      alert('리스트 추가에 실패했습니다.');
    }
  };

  const handleDeleteList = async (columnId: string) => {
    if (!board) return;
    if (!confirm('이 리스트를 삭제하시겠습니까? 리스트의 모든 카드도 삭제됩니다.')) return;

    try {
      // 해당 리스트의 모든 카드 삭제
      const cardsToDelete = cards.filter(c => c.status === columnId);
      await Promise.all(
        cardsToDelete.map(card =>
          fetch(`/api/todo/cards?id=${card.id}`, { method: 'DELETE' })
        )
      );

      // 리스트 삭제
      const columns = (board.custom_columns || []).filter(c => c.id !== columnId);
      
      document.cookie = `userId=${encodeURIComponent(user?.id || '')}; path=/; max-age=3600`;

      const response = await fetch('/api/todo/board', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: board.id,
          custom_columns: columns,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || '리스트 삭제 실패');
      }

      const { board: updatedBoard } = await response.json();
      setBoard(updatedBoard);
      setCards(cards.filter(c => c.status !== columnId));
    } catch (error) {
      logger.error('리스트 삭제 오류:', error);
      alert('리스트 삭제에 실패했습니다.');
    }
  };

  const getBackgroundStyle = () => {
    if (!board) return {};
    
    if (board.background_type === 'image') {
      return {
        backgroundImage: `url(${board.background_value})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      };
    } else {
      return {
        backgroundColor: board.background_value,
      };
    }
  };

  if (isLoading || !user) {
    return (
      <div className={styles.loading}>
        <div className={styles.spinner}></div>
        <p>로딩 중...</p>
      </div>
    );
  }

  return (
    <ThemeWrapper>
      <div className={styles.container} style={getBackgroundStyle()}>
        <Header />
        
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className={styles.boardContainer}>
            {board && (
              <div className={styles.boardHeader}>
                <h1 className={styles.boardTitle} data-driver="board-title">{board.name}</h1>
                <div className={styles.boardHeaderActions}>
                  {/* 날짜 필터 */}
                  <div className={styles.dateFilterContainer} ref={calendarRef}>
                    <button
                      className={`${styles.dateFilterBtn} ${selectedDate ? styles.dateFilterBtnActive : ''}`}
                      onClick={() => setShowCalendar(!showCalendar)}
                      title={selectedDate ? `${formatDate(new Date(selectedDate + 'T00:00:00'))} 필터링 중` : "날짜 선택"}
                    >
                      <Calendar size={18} />
                      <span>
                        {selectedDate ? formatDate(new Date(selectedDate + 'T00:00:00')) : "날짜 선택"}
                      </span>
                      {selectedDate && (
                        <X 
                          size={14} 
                          className={styles.dateFilterClear}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDate(null);
                          }}
                        />
                      )}
                    </button>
                    
                    {showCalendar && (
                      <div className={styles.calendarDropdown} onClick={(e) => e.stopPropagation()}>
                        <div className={styles.calendarHeader}>
                          <button
                            className={styles.calendarNavBtn}
                            onClick={() => setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() - 1))}
                          >
                            ‹
                          </button>
                          <span className={styles.calendarMonth}>
                            {calendarDate.getFullYear()}년 {calendarDate.getMonth() + 1}월
                          </span>
                          <button
                            className={styles.calendarNavBtn}
                            onClick={() => setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1))}
                          >
                            ›
                          </button>
                        </div>
                        <div className={styles.calendarWeekdays}>
                          {['일', '월', '화', '수', '목', '금', '토'].map(day => (
                            <div key={day} className={styles.calendarWeekday}>{day}</div>
                          ))}
                        </div>
                        <div className={styles.calendarDays}>
                          {getCalendarDays().map((day, index) => (
                            <button
                              key={index}
                              className={`
                                ${styles.calendarDay}
                                ${!day.isCurrentMonth ? styles.calendarDayOtherMonth : ''}
                                ${day.isToday ? styles.calendarDayToday : ''}
                                ${day.isSelected ? styles.calendarDaySelected : ''}
                                ${hasCardsOnDate(day.dateKey) ? styles.calendarDayHasCards : ''}
                              `}
                              onClick={() => handleDateSelect(day.date)}
                            >
                              {day.date.getDate()}
                              {hasCardsOnDate(day.dateKey) && (
                                <span className={styles.calendarDayDot}></span>
                              )}
                            </button>
                          ))}
                        </div>
                        {selectedDate && (
                          <div className={styles.calendarFooter}>
                            <button
                              className={styles.calendarClearBtn}
                              onClick={() => {
                                setSelectedDate(null);
                                setShowCalendar(false);
                              }}
                            >
                              필터 해제
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  
                  {/* 라벨 필터 */}
                  {getAllLabels().length > 0 && (
                    <div className={styles.labelFilterContainer}>
                      <div className={styles.labelFilterList}>
                        {getAllLabels().map((label) => (
                          <button
                            key={label.id}
                            className={`${styles.labelFilterBtn} ${selectedLabels.includes(label.id) ? styles.labelFilterBtnActive : ''}`}
                            onClick={() => handleLabelFilterToggle(label.id)}
                            title={label.name}
                          >
                            <span
                              className={styles.labelFilterColor}
                              style={{ backgroundColor: label.color }}
                            />
                            <span className={styles.labelFilterName}>{label.name}</span>
                            {selectedLabels.includes(label.id) && (
                              <X size={12} className={styles.labelFilterClear} />
                            )}
                          </button>
                        ))}
                      </div>
                      {selectedLabels.length > 0 && (
                        <button
                          className={styles.labelFilterClearAll}
                          onClick={() => setSelectedLabels([])}
                          title="필터 초기화"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  )}
                  
                <button
                  className={styles.settingsBtn}
                  data-driver="settings-btn"
                  onClick={() => setShowSetupModal(true)}
                >
                  <MoreVertical size={20} />
                </button>
                </div>
              </div>
            )}

            <div className={styles.columnsContainer}>
              {getAllColumns().map((column) => {
                const columnCards = getCardsByStatus(column.id);
                const isCustom = !DEFAULT_COLUMNS.find(c => c.id === column.id);
                return (
                  <Column
                    key={column.id}
                    id={column.id}
                    label={column.label}
                    cards={columnCards}
                    onCardClick={handleCardClick}
                    isAddingCard={isAddingCard === column.id}
                    onAddCardClick={() => setIsAddingCard(column.id)}
                    onCancelAdd={() => {
                      setIsAddingCard(null);
                      setNewCardTitle("");
                    }}
                    newCardTitle={newCardTitle}
                    onNewCardTitleChange={setNewCardTitle}
                    onAddCard={() => handleAddCard(column.id)}
                    isCustom={isCustom}
                    onDelete={isCustom ? () => handleDeleteList(column.id) : undefined}
                  />
                );
              })}
              {showAddListModal ? (
                <div className={styles.addListForm}>
                  <input
                    type="text"
                    className={styles.listNameInput}
                    placeholder="리스트 이름 입력..."
                    value={newListName}
                    onChange={(e) => setNewListName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        handleAddList();
                      } else if (e.key === 'Escape') {
                        setShowAddListModal(false);
                        setNewListName("");
                      }
                    }}
                    autoFocus
                  />
                  <div className={styles.addListActions}>
                    <button className={styles.addListBtn} onClick={handleAddList}>
                      추가
                    </button>
                    <button 
                      className={styles.cancelListBtn}
                      onClick={() => {
                        setShowAddListModal(false);
                        setNewListName("");
                      }}
                    >
                      <X size={18} />
                    </button>
                  </div>
                </div>
              ) : (
              <button 
                className={styles.addListButton}
                data-driver="add-list"
                onClick={() => setShowAddListModal(true)}
              >
                <Plus size={20} />
                리스트 추가
              </button>
              )}
            </div>

            <DragOverlay>
              {activeId ? (
                <CardPreview card={cards.find(c => c.id === activeId)!} />
              ) : null}
            </DragOverlay>
          </div>
        </DndContext>

        {showSetupModal && (
          <BoardSetupModal
            board={board}
            onClose={() => setShowSetupModal(false)}
            onComplete={handleSetupComplete}
            onUpdate={loadBoard}
          />
        )}

        {showCardModal && selectedCard && (
          <CardDetailModal
            card={selectedCard}
            board={board!}
            userId={user?.id || ''}
            onClose={() => {
              setShowCardModal(false);
              setSelectedCard(null);
            }}
            onUpdate={handleCardUpdate}
            onDelete={handleCardDelete}
          />
        )}

      </div>
    </ThemeWrapper>
  );
}

// Column Component
function Column({
  id,
  label,
  cards,
  onCardClick,
  isAddingCard,
  onAddCardClick,
  onCancelAdd,
  newCardTitle,
  onNewCardTitleChange,
  onAddCard,
  isCustom = false,
  onDelete,
}: {
  id: string;
  label: string;
  cards: Card[];
  onCardClick: (card: Card) => void;
  isAddingCard: boolean;
  onAddCardClick: () => void;
  onCancelAdd: () => void;
  newCardTitle: string;
  onNewCardTitleChange: (title: string) => void;
  onAddCard: () => void;
  isCustom?: boolean;
  onDelete?: () => void;
}) {
  const sortableCards = cards.map(c => c.id);
  const { setNodeRef } = useDroppable({
    id: id,
  });

  return (
      <div ref={setNodeRef} className={styles.column} data-driver="column">
        <div className={styles.columnHeader}>
          <h2 className={styles.columnTitle}>{label}</h2>
          <div className={styles.columnHeaderActions}>
            <span className={styles.cardCount}>{cards.length}</span>
            {isCustom && onDelete && (
              <button
                className={styles.deleteColumnBtn}
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete();
                }}
                title="리스트 삭제"
              >
                <X size={16} />
              </button>
            )}
          </div>
      </div>

      <SortableContext items={sortableCards} strategy={verticalListSortingStrategy}>
        <div className={styles.cardsList}>
          {cards.length === 0 && !isAddingCard && (
            <div className={styles.emptyColumn}>
              <p>카드를 추가해보세요</p>
            </div>
          )}
          
          {cards.map((card) => (
            <SortableCard key={card.id} card={card} onClick={() => onCardClick(card)} />
          ))}

          {isAddingCard && (
            <div className={styles.addCardForm}>
              <input
                type="text"
                className={styles.cardInput}
                placeholder="제목을 입력하거나 링크를 붙여넣으세요"
                value={newCardTitle}
                onChange={(e) => onNewCardTitleChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    onAddCard();
                  } else if (e.key === 'Escape') {
                    onCancelAdd();
                  }
                }}
                autoFocus
              />
              <div className={styles.addCardActions}>
                <button className={styles.addCardBtn} onClick={onAddCard}>
                  카드 추가
                </button>
                <button className={styles.cancelBtn} onClick={onCancelAdd}>
                  <X size={16} />
                </button>
              </div>
            </div>
          )}

          {!isAddingCard && (
            <button className={styles.addCardButton} data-driver="add-card" onClick={onAddCardClick}>
              <Plus size={16} />
              카드 추가
            </button>
          )}
        </div>
      </SortableContext>
    </div>
  );
}

// 취소선 포맷팅 함수
const formatDescriptionWithStrikethrough = (text: string): string => {
  if (!text) return '';
  
  // HTML 이스케이프 처리
  const escapeHtml = (str: string) => {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  };
  
  // 줄 단위로 처리
  const lines = text.split('\n');
  const formattedLines = lines.map(line => {
    let formattedLine = escapeHtml(line);
    
    // ~~텍스트~~ 형식 (양쪽 다 있는 경우) - 가장 우선순위
    formattedLine = formattedLine.replace(/~~([^~]+?)~~/g, '<del>$1</del>');
    
    // ~~~텍스트 형식 (3개 이상 틸드로 시작, 줄 끝까지)
    formattedLine = formattedLine.replace(/~~~+\s*([^~\n]*?)$/g, '<del>$1</del>');
    
    // 텍스트~~ 형식 (끝에 틸드 2개 이상, 시작 틸드 없는 경우)
    formattedLine = formattedLine.replace(/([^~\n]+?)~~(?!~)/g, '<del>$1</del>');
    
    // ~~텍스트 형식 (시작에 틸드 2개, 끝 틸드 없는 경우)
    formattedLine = formattedLine.replace(/~~([^~\n]+?)(?!~)/g, '<del>$1</del>');
    
    return formattedLine;
  });
  
  // 줄바꿈으로 다시 합치기
  return formattedLines.join('<br />');
};

// Sortable Card Component
function SortableCard({ card, onClick }: { card: Card; onClick: () => void }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: card.id });

  // 회전 없이 이동만 적용
  const style = {
    transform: transform
      ? `translate3d(${transform.x || 0}px, ${transform.y || 0}px, 0)`
      : undefined,
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  // 클릭 이벤트 처리 (드래그가 아닐 때만)
  const handleCardClick = (e: React.MouseEvent) => {
    // 드래그 핸들을 클릭한 경우는 무시
    if ((e.target as HTMLElement).closest('.dragHandle')) {
      return;
    }
    e.stopPropagation();
    onClick();
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      className={styles.card}
      data-driver="card"
      data-dragging={isDragging}
      onClick={handleCardClick}
    >
      {/* 드래그 핸들 영역 */}
      <div {...listeners} className={styles.dragHandle} data-driver="drag-handle">
        <MoreVertical size={20} />
      </div>
      {card.cover_image && (
        <div className={styles.cardCover}>
          <img src={card.cover_image} alt={card.title} />
        </div>
      )}
      <div className={styles.cardContent}>
        {card.labels && card.labels.length > 0 && (
          <div className={styles.cardLabels}>
            {card.labels.map((label) => (
              <span
                key={label.id}
                className={styles.cardLabel}
                style={{ backgroundColor: label.color }}
                title={label.name}
              >
                {label.name}
              </span>
            ))}
          </div>
        )}
        <h3 className={styles.cardTitle}>{card.title}</h3>
        {card.description && (
          <p 
            className={styles.cardDescription}
            dangerouslySetInnerHTML={{
              __html: formatDescriptionWithStrikethrough(card.description)
            }}
          />
        )}
        <div className={styles.cardMeta}>
          <span className={styles.cardDate}>
            {new Date(card.created_at).toLocaleDateString('ko-KR')}
          </span>
        </div>
      </div>
    </div>
  );
}

// Card Preview for Drag Overlay
function CardPreview({ card }: { card: Card }) {
  return (
    <div className={styles.cardPreview}>
      {card.cover_image && (
        <div className={styles.cardCover}>
          <img src={card.cover_image} alt={card.title} />
        </div>
      )}
      <div className={styles.cardContent}>
        <h3 className={styles.cardTitle}>{card.title}</h3>
        {card.description && (
          <p 
            className={styles.cardDescription}
            dangerouslySetInnerHTML={{
              __html: formatDescriptionWithStrikethrough(card.description)
            }}
          />
        )}
      </div>
    </div>
  );
}

