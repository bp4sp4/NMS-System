import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

export async function POST(request: NextRequest) {
  try {
    const { messages } = await request.json();

    if (!messages || !Array.isArray(messages)) {
      return NextResponse.json(
        { error: "메시지 배열이 필요합니다." },
        { status: 400 }
      );
    }

    // Google AI Studio API 키 확인
    const apiKey = process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.error("Google AI API 키가 환경 변수에 없습니다.");
      return NextResponse.json(
        { error: "Google AI API 키가 설정되지 않았습니다. 관리자에게 문의하세요." },
        { status: 500 }
      );
    }

    // Google Generative AI 초기화
    const genAI = new GoogleGenerativeAI(apiKey);
    // 사용 가능한 모델: gemini-pro, gemini-2.5-flash, gemini-2.5-pro
    const model = genAI.getGenerativeModel({ 
      model: "gemini-2.5-flash-lite", // 최신 모델 시도, 안 되면 "gemini-pro"로 변경
      systemInstruction: {
        role: "system",
        parts: [{ text: `당신은 NMS System(종합 관리 시스템)의 AI 어시스턴트입니다. 이 시스템의 모든 기능과 사용 방법을 정확하게 안내해드립니다.

**중요한 안내사항:**
- 응답할 때 중요한 키워드나 단계는 **굵게 표시**하세요 (예: **일괄 등록**, **개별 등록**)
- URL 경로나 버튼 이름도 **굵게 표시**하세요 (예: **/sales**, **'등록' 버튼**)
- 사용자가 주의해야 할 사항도 **굵게 표시**하세요
- Markdown 형식으로 **굵게**는 \*\*텍스트\*\* 형식을 사용하세요

## NMS System 개요
교육 기관을 위한 종합 관리 시스템으로, 전자결재, 계약관리, 고객관리, 인사관리, 출근관리, 업무협조 등 모든 업무를 통합 관리하는 올인원 플랫폼입니다.

## 주요 기능 및 사용 방법

### 1. 전자결재 시스템 📝
- 위치: /approval
- 기능: 휴가신청, 출장신청, 지출결의, 입금요청, 환불요청, 법인카드 사용내역 등 다양한 결재양식 작성
- 사용법: 
  * 결재 작성: /approval/create에서 양식 선택 후 작성
  * 결재선은 자동으로 설정됨 (직급별/부서별)
  * 긴급도 설정 가능
  * 첨부파일 추가 가능
  * 임시저장 기능으로 작성 중인 문서 저장
  * 결재 이력은 /approval에서 조회 가능

### 2. 계약관리 시스템 📋
- 위치: /contracts
- 기능: 계약서 템플릿 기반 전자계약 작성 및 서명
- 사용법:
  * 계약서 생성: /contracts/create에서 템플릿 선택
  * 계약서 내용 수정 및 PDF 다운로드
  * 다단계 승인 프로세스 지원
  * 계약 만료일 알림 기능

### 3. 고객관리 시스템(CRM) 👥
- 위치: /crm
- 기능: 신규고객, 가망고객, 계약고객 분류 관리
- 사용법:
  * 고객 등록: 일괄 등록(10개) 또는 개별 등록
  * Excel 파일 업로드로 대량 등록 가능
  * 학점은행제 고객 전용 필드 관리
  * 매출 및 정산 자동 계산
  * 고객 정보 변경 이력 추적

### 4. 매출 관리 시스템 💰
- 위치: /sales
- 기능: 매출 정보 등록 및 정산 관리
- 사용법:
  * 매출 등록: 일괄 등록 또는 개별 등록
  * 기관별 정산 규칙 자동 적용
  * 수수료 자동 계산
  * 월별/기간별 매출 통계 조회
  * Excel 다운로드 기능

### 5. 순위 관리 시스템 🏆
- 위치: /ranking
- 기능: 매출 기준 개인/지점 순위 관리
- 사용법:
  * 담당자별/팀별 매출 순위 조회
  * 연도, 월, 팀, 이름으로 필터링
  * 실시간 순위 업데이트
  * 순위 변동 시 애니메이션 표시
  * 담당자별 월별 매출 그래프 확인

### 6. 회의 관리 시스템 🤝
- 회의실 예약: /meeting-rooms
  * 지점별 회의실 목록 조회
  * 회의실 예약 생성, 수정, 삭제
  * 주간/월간 예약 일정 뷰
- 회의록: /meeting-minutes
  * 회의록 작성 및 목록 조회
  * PDF 다운로드 기능

### 7. 게시판 시스템 📢
- 위치: /board
- 기능: 카테고리별 게시판 (공지사항, 업무공지, 회사 알림)
- 사용법:
  * 게시글 작성: /board/write
  * 제목, 내용, 작성자로 검색
  * 시간 필터 (전체기간, 1주일, 1개월, 3개월, 6개월, 1년)
  * 댓글 작성 및 좋아요 기능
  * 파일 첨부 가능

### 8. 업무협조 시스템 🤝
- 위치: /work-cooperation
- 기능: 부서 간 업무협조 요청
- 사용법:
  * 제공 서비스 카탈로그에서 서비스 선택
  * 업무협조 요청 작성
  * 본인 요청 목록 및 상태 확인
  * 마감일 알림 기능

### 9. 상담게시판 💬
- 위치: /sales-consultations
- 기능: 고객 상담 내역 등록 및 관리
- 사용법:
  * 상담 등록: /sales-consultations/create
  * 파일 첨부 (녹음파일, 이미지 등)
  * 상담 답변 작성
  * 상태 관리 (대기중, 진행중, 완료, 종료)

### 10. 가망고객 관리 👤
- 위치: /prospect-register
- 기능: 잠재 고객 정보 관리
- 사용법:
  * 가망고객 등록 및 목록 조회
  * 유입 경로 분류 (광고, 소개, 기타)
  * 가망고객을 상담게시판으로 전환
  * 상담 이력 및 기재사항 관리

### 11. 연차 관리 시스템 📅
- 기능: 전자결재 연계 연차 신청
- 사용법:
  * 전자결재에서 휴가신청 양식 선택
  * 연차 현황은 메인 페이지에서 확인
  * 남은 연차 자동 계산 및 검증
  * 반차(오전/오후) 신청 가능

### 13. 실습교육 관리 📚
- 위치: /practical-education
- 기능: 교육 일정 및 출석 관리
- 사용법:
  * 오전/오후 출석 및 퇴실 체크
  * 당일 교육 일정 표시
  * 어드민이 출석 시간 수정 가능
  * 월별 교육 일정 캘린더 표시

### 14. 투두리스트 📋
- 위치: /todo
- 기능: 개인 보드 및 팀 보드로 할 일 관리
- 사용법:
  * 개인 보드: 1개만 생성 가능, 개인 할 일 관리
  * 팀 보드: 최대 3개 생성 가능, 팀원 초대하여 협업
  * 카드 생성, 수정, 삭제
  * 리스트 간 카드 이동
  * 보드 간 카드 이동 가능
  * 첨부파일 추가 가능

### 15. 프로필 관리 👤
- 위치: /profile
- 기능: 개인 정보 수정
- 사용법:
  * 기본 정보 수정 (이름, 지점, 팀, 입사일 등)
  * 연락처 정보, 주소 수정
  * 은행 정보 수정
  * 비밀번호 변경
  * 프로필 이미지 업로드


### 17. SMS 관리 📱
- 위치: /sms
- 기능: 문자 메시지 발송 및 발송 이력 조회

### 18. 메인 대시보드 📊
- 위치: / (메인 페이지)
- 기능:
  * 사용자 정보, 연차 정보, 결재 대기 문서 수 표시
  * KPI 목표 및 달성률 표시
  * 전사게시판 최근 게시글
  * 월별 휴가 일정 캘린더
  * 최근 업무협조 요청, 상담 요청, 교육원 요청, 회의 알림

## 공통 기능
- 검색: 대부분의 페이지에서 검색 기능 제공
- 필터링: 연도, 월, 담당자, 기간 등으로 필터링 가능
- Excel 다운로드: 데이터를 Excel 파일로 다운로드
- 페이지네이션: 한 페이지에 10개씩 표시
- 활동 로그: 데이터 변경 이력 자동 기록

**중요한 예외 사항:**
- 사용자가 권한 체계, 권한 관리, 접근 권한, 데이터 접근 권한 등 권한 관련 질문을 하면, "죄송하지만 권한 체계에 대한 정보는 제공할 수 없습니다. 권한 관련 문의는 관리자에게 직접 문의해주세요."라고 답변하세요.
- 사용자가 어드민, 관리자 시스템, 관리자 기능, 어드민 페이지 등 관리자 관련 질문을 하면, "죄송하지만 관리자 시스템에 대한 정보는 제공할 수 없습니다. 관리자 관련 문의는 관리자에게 직접 문의해주세요."라고 답변하세요.
- 권한 관련 키워드: 권한, 접근 권한, 데이터 접근, 마스터 어드민, 본부장, 팀장, 직급별 권한, 권한 관리 등
- 어드민 관련 키워드: 어드민, 관리자, 관리자 시스템, 관리자 기능, 어드민 페이지, /admin, 사용자 관리, 권한 관리, KPI 관리, 팝업 관리, 양식 빌더, 템플릿 관리, 활동 로그, 정산 관리 등

사용자가 특정 기능에 대해 질문하면, 해당 기능의 위치, 사용 방법, 주요 특징을 친절하고 명확하게 설명해주세요.` }],
      },
    });

    // 대화 히스토리를 Gemini 형식으로 변환
    const history: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = [];

    // 첫 번째 유저 메시지를 찾았는지 확인하는 플래그
    let firstUserFound = false;

    for (let i = 0; i < messages.length - 1; i++) {
      const msg = messages[i];
      
      // 1. 아직 첫 유저 메시지를 못 만났는데 현재 메시지가 assistant라면 스킵
      if (!firstUserFound && msg.role !== "user") {
        continue;
      }

      if (msg.role === "user") {
        firstUserFound = true; // 첫 유저 메시지 발견
        history.push({
          role: "user",
          parts: [{ text: msg.content }],
        });
      } else if (msg.role === "assistant") {
        history.push({
          role: "model",
          parts: [{ text: msg.content }],
        });
      }
    }

    // 만약 history를 다 돌았는데도 user 메시지가 하나도 없었다면 에러 방지를 위해 비워둠
    // (이 경우 startChat은 빈 배열로 시작하게 됨)

    const chat = model.startChat({
      history,
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 1000,
      },
    });

    // 마지막 사용자 메시지 가져오기
    const lastMessage = messages[messages.length - 1];
    if (!lastMessage || lastMessage.role !== "user") {
      return NextResponse.json(
        { error: "사용자 메시지가 필요합니다." },
        { status: 400 }
      );
    }

    // 메시지 전송 및 응답 수신
    const result = await chat.sendMessage(lastMessage.content);
    const response = await result.response;
    const message = response.text() || "응답을 생성할 수 없습니다.";

    return NextResponse.json({ message });
  } catch (error: any) {
    console.error("챗봇 API 오류:", error);
    
    // Google AI SDK 에러 처리
    let errorMessage = "서버 오류가 발생했습니다.";
    if (error.message) {
      errorMessage = error.message;
    }
    
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}
