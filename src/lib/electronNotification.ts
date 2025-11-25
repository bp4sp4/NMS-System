/**
 * Electron 앱에 알림을 보내는 유틸리티 함수
 * 
 * 웹에서 Electron 앱(포트 3001)으로 알림을 전송합니다.
 */

const ELECTRON_API_URL = process.env.ELECTRON_API_URL || 'http://localhost:3001/api/notification';

export interface ElectronNotificationData {
  title: string;
  body: string;
  icon?: string;
  silent?: boolean;
  priority?: 'low' | 'normal' | 'high';
}

/**
 * Electron 앱에 알림 전송
 * @param notification 알림 데이터
 * @returns 성공 여부
 */
export async function sendToElectron(notification: ElectronNotificationData): Promise<boolean> {
  try {
    // Electron 앱이 실행 중인지 확인 (선택적)
    // 실제로는 항상 시도하고 실패해도 무시
    
    const response = await fetch(ELECTRON_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: notification.title,
        body: notification.body,
        icon: notification.icon || '',
        silent: notification.silent || false,
      }),
    });

    if (response.ok) {
      const data = await response.json();
      return data.success === true;
    }

    return false;
  } catch (error) {
    // Electron 앱이 실행 중이 아니면 연결 오류가 발생할 수 있음
    // 이는 정상적인 상황이므로 에러를 무시
    console.log('Electron 앱에 알림 전송 실패 (앱이 실행 중이 아닐 수 있음):', error);
    return false;
  }
}

/**
 * 업무협조 요청 알림 전송
 */
export async function notifyWorkCooperationRequest(
  recipientEmail: string,
  requesterName: string,
  title: string
): Promise<void> {
  await sendToElectron({
    title: '새 업무협조 요청',
    body: `${requesterName}님이 업무협조를 요청했습니다: ${title}`,
  });
}

/**
 * 상담 요청 알림 전송
 */
export async function notifySalesConsultation(
  customerName: string,
  inquiryType?: string
): Promise<void> {
  await sendToElectron({
    title: '새 상담 요청',
    body: `${customerName}님의 상담 요청이 등록되었습니다${inquiryType ? ` (${inquiryType})` : ''}`,
  });
}

/**
 * 교육원 요청 알림 전송
 */
export async function notifyInstitutionRequest(
  institution: string,
  studentName: string
): Promise<void> {
  await sendToElectron({
    title: '새 교육원 요청',
    body: `${institution} - ${studentName}님의 요청이 등록되었습니다`,
  });
}

/**
 * 회의 알림 전송
 */
export async function notifyMeeting(
  title: string,
  roomName: string,
  minutesUntilStart?: number
): Promise<void> {
  const body = minutesUntilStart 
    ? `${minutesUntilStart}분 후 "${title}" 회의가 시작됩니다 (${roomName})`
    : `"${title}" 회의가 예약되었습니다 (${roomName})`;
    
  await sendToElectron({
    title: minutesUntilStart ? '회의 시작 예정' : '새 회의 예약',
    body: body,
    priority: minutesUntilStart && minutesUntilStart <= 15 ? 'high' : 'normal',
  });
}

/**
 * 고객 수정 내역 알림 전송 (관리자용)
 */
export async function notifyCustomerEdit(
  editorName: string,
  fieldCount: number
): Promise<void> {
  await sendToElectron({
    title: '고객 정보 수정',
    body: `${editorName}님이 고객 정보를 수정했습니다 (${fieldCount}개 필드 변경)`,
  });
}

