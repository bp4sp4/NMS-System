import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin, supabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { getCustomerEditLogs } from '@/lib/customerEditLog';

// Electron 알림 앱을 위한 통합 알림 API
export async function GET(request: NextRequest) {
  try {
    const client = supabaseAdmin || supabase;
    
    if (!client) {
      logger.error('Supabase client not available');
      return NextResponse.json({ error: 'Supabase client not available' }, { status: 500 });
    }

    const url = new URL(request.url);
    let userId = url.searchParams.get('user_id');
    const email = url.searchParams.get('email'); // 이메일로도 조회 가능
    const lastChecked = url.searchParams.get('last_checked'); // ISO timestamp
    const notificationTypes = url.searchParams.get('types')?.split(',') || ['all']; // 'customer_edit', 'work_cooperation', 'sales_consultation', 'institution_request', 'meeting'

    // 디버깅: 요청 URL과 파라미터 로그
    logger.log('알림 API 요청:', {
      fullUrl: request.url,
      pathname: url.pathname,
      searchParams: Object.fromEntries(url.searchParams.entries()),
      userId,
      email,
      lastChecked,
      types: notificationTypes,
    });

    // 사용자 정보 조회 (userId 또는 email로)
    let isSuperAdmin = false;
    let userName = '';
    
    if (!userId && email) {
      try {
        logger.log('이메일로 사용자 ID 조회:', { email });
        const { data: userData, error: userError } = await client
          .from('users')
          .select('id, name, is_super_admin')
          .eq('email', email)
          .single();

        if (userError || !userData) {
          logger.error('이메일로 사용자 조회 실패:', { email, error: userError });
        } else {
          userId = userData.id;
          isSuperAdmin = !!userData.is_super_admin;
          userName = userData.name || '';
          logger.log('사용자 ID 조회 성공:', { email, userId, isSuperAdmin });
        }
      } catch (error) {
        logger.error('이메일로 사용자 ID 조회 중 예외:', error);
      }
    } else if (userId) {
      // userId가 있는 경우 사용자 정보 조회
      try {
        const { data: userData } = await client
          .from('users')
          .select('id, name, is_super_admin')
          .eq('id', userId)
          .single();
        
        if (userData) {
          isSuperAdmin = !!userData.is_super_admin;
          userName = userData.name || '';
        }
      } catch (error) {
        logger.error('사용자 정보 조회 오류:', error);
      }
    }

    const notifications: any[] = [];
    const now = new Date();
    // 오늘 날짜의 시작 시간 (00:00:00) - 오늘 이전 알림 제외용
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    
    // lastChecked가 없거나 너무 오래된 경우, 최근 24시간 내의 요청을 조회
    let lastCheckedDate: Date;
    if (lastChecked) {
      const parsedDate = new Date(lastChecked);
      // lastChecked가 24시간 이내면 사용, 아니면 24시간 전으로 설정
      const hoursSinceLastCheck = (now.getTime() - parsedDate.getTime()) / (1000 * 60 * 60);
      if (hoursSinceLastCheck > 24) {
        lastCheckedDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        logger.log('lastChecked가 너무 오래됨, 24시간 전으로 조정:', {
          lastChecked,
          hoursSinceLastCheck: hoursSinceLastCheck.toFixed(2),
          adjustedDate: lastCheckedDate.toISOString()
        });
      } else {
        lastCheckedDate = parsedDate;
      }
    } else {
      lastCheckedDate = new Date(now.getTime() - 24 * 60 * 60 * 1000); // 기본 24시간 전
    }

    // 1. 고객 수정 내역 알림 (마스터 어드민은 모든 알림, 일반 사용자는 자신이 수정한 것만)
    if (userId && (notificationTypes.includes('all') || notificationTypes.includes('customer_edit'))) {
      try {
        const editLogs = await getCustomerEditLogs(undefined, 50);
        const newEditLogs = editLogs.filter(log => {
          const editedAt = log.edited_at ? new Date(log.edited_at) : null;
          if (!editedAt || editedAt <= lastCheckedDate) {
            return false;
          }

          // 마스터 어드민은 모든 수정 내역, 일반 사용자는 자신이 수정한 것만
          if (isSuperAdmin) {
            return true;
          }
          return log.edited_by === userId;
        });

        // 고객 정보를 한 번에 조회 (modification_request 상태 및 고객명 확인용)
        const customerIds = [...new Set(newEditLogs.map(log => log.customer_id))];
        let customersData: Record<string, { modification_request?: string; customer_name?: string }> = {};
        
        if (customerIds.length > 0) {
          try {
            const { data: customers, error: customersError } = await client
              .from('customers')
              .select('id, modification_request, customer_name')
              .in('id', customerIds);
            
            if (!customersError && customers) {
              customersData = customers.reduce((acc: Record<string, any>, customer: any) => {
                acc[customer.id] = {
                  modification_request: customer.modification_request || 'none',
                  customer_name: customer.customer_name || '고객',
                };
                return acc;
              }, {});
            }
          } catch (error) {
            logger.error('고객 정보 조회 오류:', error);
          }
        }

        // 필드명 한글 매핑
        const fieldLabels: Record<string, string> = {
          customer_name: "고객명",
          contact: "연락처",
          institution: "등록기관",
          course_type: "과정유형",
          detail_course: "과정",
          education: "학력",
          region: "지역",
          sub_region: "세부지역",
          payment_date: "결제일",
          payment_amount: "결제금액",
          class_start_date: "개강일",
          student_id: "학생ID",
          subject_theory_count: "이론과목수",
          subject_face_to_face_count: "대면과목수",
          subject_practice_count: "실습과목수",
          inflow_path: "유입경로",
          notes: "기재사항",
          special_note: "특이사항",
          manager: "담당자",
          team: "팀",
          branch: "지점",
          status: "상태",
        };

        // 값 포맷팅 함수
        const formatValue = (value: any, fieldName: string): string => {
          if (value === null || value === undefined || value === "") {
            return "-";
          }
          
          // 날짜 필드
          if (fieldName.includes("date") || fieldName.includes("Date")) {
            if (typeof value === "string") {
              return value.split("T")[0];
            }
            return String(value);
          }
          
          // 금액 필드
          if (fieldName.includes("amount") || fieldName.includes("Amount")) {
            return new Intl.NumberFormat("ko-KR").format(Number(value)) + "원";
          }
          
          // 숫자 필드
          if (typeof value === "number") {
            return String(value);
          }
          
          return String(value);
        };

        newEditLogs.forEach(log => {
          const editedFields = log.edited_fields || {};
          const fieldCount = Object.keys(editedFields).length;
          const editTimestamp = log.edited_at || log.created_at;
          
          // timestamp가 없으면 건너뛰기
          if (!editTimestamp) {
            return;
          }
          
          const editDate = new Date(editTimestamp);
          
          // 오늘 날짜가 지난 알림은 제외 (오늘 날짜 이후만 알림)
          if (editDate < todayStart) {
            return;
          }
          
          // 수정 요청이 해제된 고객은 알림 제외
          // modification_request가 'none', null, 또는 undefined인 경우 제외
          const customer = customersData[log.customer_id];
          const modificationRequest = customer?.modification_request || 'none';
          
          // 수정 요청이 'none'이거나 null/undefined인 경우 알림 제외
          // 'requested' 상태일 때만 알림 표시
          if (modificationRequest !== 'requested') {
            logger.log('수정 요청이 해제된 고객 - 알림 제외:', {
              customer_id: log.customer_id,
              log_id: log.id,
              modification_request: modificationRequest,
              has_customer_data: !!customer,
            });
            return;
          }
          
          const customerName = customer?.customer_name || '고객';
          
          // 변경된 필드 상세 정보 생성
          const editedFieldsDetails: string[] = [];
          const fieldKeys = Object.keys(editedFields);
          
          // 최대 3개 필드만 상세 표시, 나머지는 요약
          const maxFieldsToShow = 3;
          const fieldsToShow = fieldKeys.slice(0, maxFieldsToShow);
          
          fieldsToShow.forEach(fieldKey => {
            const fieldLabel = fieldLabels[fieldKey] || fieldKey;
            const fieldData = editedFields[fieldKey];
            const oldValue = formatValue(fieldData?.old, fieldKey);
            const newValue = formatValue(fieldData?.new, fieldKey);
            editedFieldsDetails.push(`${fieldLabel}: ${oldValue} → ${newValue}`);
          });
          
          // 알림 메시지 생성
          let message = '';
          if (fieldCount === 1 && editedFieldsDetails.length === 1) {
            // 필드가 1개인 경우 상세 정보 표시
            message = `${log.edited_by_name}님이 ${customerName}님의 ${editedFieldsDetails[0]}`;
          } else if (fieldCount <= maxFieldsToShow) {
            // 필드가 3개 이하인 경우 모든 필드 표시
            message = `${log.edited_by_name}님이 ${customerName}님의 정보를 수정했습니다:\n${editedFieldsDetails.join('\n')}`;
          } else {
            // 필드가 많은 경우 요약 + 주요 필드만 표시
            message = `${log.edited_by_name}님이 ${customerName}님의 정보를 수정했습니다 (${fieldCount}개 필드 변경):\n${editedFieldsDetails.join('\n')}\n... 외 ${fieldCount - maxFieldsToShow}개 필드`;
          }
          
          notifications.push({
            id: `customer_edit_${log.id}`,
            type: 'customer_edit',
            title: '고객 정보 수정',
            message: message,
            data: {
              customer_id: log.customer_id,
              customer_name: customerName,
              edited_by: log.edited_by_name,
              edited_by_id: log.edited_by,
              edited_fields: Object.keys(editedFields),
              edited_fields_details: editedFields, // 전체 상세 정보
              edited_at: log.edited_at,
            },
            timestamp: editTimestamp,
            priority: 'normal',
          });
        });
      } catch (error) {
        logger.error('고객 수정 내역 조회 오류:', error);
      }
    }

    // 2. 업무협조 요청 알림 (마스터 어드민은 모든 요청, 일반 사용자는 자신이 받은 요청만)
    if (userId && (notificationTypes.includes('all') || notificationTypes.includes('work_cooperation'))) {
      try {
        logger.log('업무협조 요청 알림 조회 시작:', {
          userId,
          isSuperAdmin,
          lastCheckedDate: lastCheckedDate.toISOString(),
        });

        // 업무협조 요청 조회
        let workQuery = client
          .from('work_cooperation_requests')
          .select('*, requester:users!work_cooperation_requests_requester_id_fkey(name)')
          .eq('status', 'pending')
          .order('created_at', { ascending: false })
          .limit(20);
        
        // 마스터 어드민이 아니면 자신이 받은 요청만
        if (!isSuperAdmin) {
          workQuery = workQuery.eq('recipient_id', userId);
        }
        
        // lastChecked가 있고 24시간 이내면 해당 시간 이후만 조회
        if (lastChecked) {
          const hoursSinceLastCheck = (now.getTime() - lastCheckedDate.getTime()) / (1000 * 60 * 60);
          if (hoursSinceLastCheck <= 24) {
            workQuery = workQuery.gte('created_at', lastCheckedDate.toISOString());
          }
          // 24시간 이상 지났으면 모든 pending 요청 조회 (조건 없음)
        }
        
        const { data: workRequests, error: workError } = await workQuery;

        if (workError) {
          logger.error('업무협조 요청 조회 오류:', {
            error: workError,
            userId,
            message: workError.message,
            code: workError.code,
          });
        } else {
          logger.log('업무협조 요청 조회 결과:', {
            userId,
            count: workRequests?.length || 0,
            lastCheckedDate: lastCheckedDate.toISOString(),
            requests: workRequests?.map((r: any) => ({
              id: r.id,
              title: r.title,
              recipient_id: r.recipient_id,
              status: r.status,
              created_at: r.created_at,
              requester_name: r.requester?.name,
              isAfterLastChecked: new Date(r.created_at) > lastCheckedDate,
            })),
          });

          if (workRequests && workRequests.length > 0) {
            logger.log('업무협조 요청 알림 추가:', {
              count: workRequests.length,
              userId,
            });
            workRequests.forEach((req: any) => {
              const requestDate = new Date(req.created_at);
              
              // 오늘 날짜가 지난 알림은 제외 (오늘 날짜 이후만 알림)
              if (requestDate < todayStart) {
                return;
              }
              
              notifications.push({
                id: `work_cooperation_${req.id}`,
                type: 'work_cooperation',
                title: '새 업무협조 요청',
                message: `${req.requester?.name || '알 수 없는 사용자'}님이 업무협조를 요청했습니다: ${req.title}`,
                data: {
                  request_id: req.id,
                  title: req.title,
                  deadline_end: req.deadline_end,
                  requester_name: req.requester?.name,
                },
                timestamp: req.created_at,
                priority: req.deadline_end && new Date(req.deadline_end) < new Date(now.getTime() + 24 * 60 * 60 * 1000) ? 'high' : 'normal',
              });
            });
          } else {
            logger.log('업무협조 요청 알림 없음:', {
              userId,
              reason: workRequests?.length === 0 ? '조회된 요청 없음' : 'workRequests가 null',
              lastCheckedDate: lastCheckedDate.toISOString(),
            });
          }
        }
      } catch (error) {
        logger.error('업무협조 요청 조회 중 예외 발생:', {
          error,
          userId,
          message: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    // 3. 상담 요청 알림 (마스터 어드민은 모든 요청, 일반 사용자는 자신과 관련된 것만)
    // 상담 알림은 오늘 날짜 필터링에서 제외 (제외 요청)
    if (userId && (notificationTypes.includes('all') || notificationTypes.includes('sales_consultation'))) {
      try {
        logger.log('상담 요청 알림 조회 시작:', {
          userId,
          isSuperAdmin,
          lastCheckedDate: lastCheckedDate.toISOString(),
        });

        let consultQuery = client
          .from('sales_consultations')
          .select(`
            *,
            author:users!sales_consultations_author_id_fkey(id, name, email),
            assigned_user:users!sales_consultations_assigned_to_fkey(id, name, email)
          `)
          .eq('status', 'pending')
          .gte('created_at', lastCheckedDate.toISOString())
          .order('created_at', { ascending: false })
          .limit(20);
        
        // 마스터 어드민이 아니면 자신이 작성자이거나 할당받은 상담 요청만
        if (!isSuperAdmin) {
          consultQuery = consultQuery.or(`author_id.eq.${userId},assigned_to.eq.${userId}`);
        }
        
        const { data: consultations, error: consultError } = await consultQuery;

        if (consultError) {
          logger.error('상담 요청 조회 오류:', {
            error: consultError,
            userId,
            message: consultError.message,
            code: consultError.code,
          });
        } else {
          logger.log('상담 요청 조회 결과:', {
            userId,
            count: consultations?.length || 0,
            consultations: consultations?.map((c: any) => ({
              id: c.id,
              title: c.title,
              author_id: c.author_id,
              assigned_to: c.assigned_to,
              created_at: c.created_at,
            })),
          });

          if (consultations && consultations.length > 0) {
            consultations.forEach((consult: any) => {
              const authorName = consult.author?.name || '알 수 없는 사용자';
              
              notifications.push({
                id: `sales_consultation_${consult.id}`,
                type: 'sales_consultation',
                title: '새 상담 요청',
                message: `${authorName}님이 상담 요청을 등록했습니다: ${consult.title || '제목 없음'}`,
                data: {
                  consultation_id: consult.id,
                  title: consult.title,
                  author_name: authorName,
                  author_id: consult.author_id,
                  assigned_to: consult.assigned_to,
                },
                timestamp: consult.created_at,
                priority: consult.priority === 'urgent' || consult.priority === 'high' ? 'high' : 'normal',
              });
            });
          } else {
            logger.log('상담 요청 알림 없음:', {
              userId,
              reason: consultations?.length === 0 ? '조회된 요청 없음' : 'consultations가 null',
              lastCheckedDate: lastCheckedDate.toISOString(),
            });
          }
        }
      } catch (error) {
        logger.error('상담 요청 조회 중 예외 발생:', {
          error,
          userId,
          message: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    // 4. 교육원 요청 알림
    if (userId && (notificationTypes.includes('all') || notificationTypes.includes('institution_request'))) {
      try {
        // 사용자가 교육원 담당자인지 확인
        const { data: userData } = await client
          .from('users')
          .select('is_institution_manager, is_admin, is_super_admin')
          .eq('id', userId)
          .single();

        const isInstitutionManager = !!userData?.is_institution_manager;
        const isAdmin = !!userData?.is_admin || !!userData?.is_super_admin;

        if (isInstitutionManager || isAdmin) {
          // 교육원 담당자의 경우 자신의 기관 요청만
          let query = client
            .from('institution_requests')
            .select('*')
            .eq('is_processed_by_manager', false)
            .gte('created_at', lastCheckedDate.toISOString())
            .order('created_at', { ascending: false })
            .limit(20);

          // 관리자가 아니면 자신의 기관 요청만
          if (!isAdmin && isInstitutionManager) {
            const { data: institutionData } = await client
              .from('institution_managers')
              .select('institution')
              .eq('user_id', userId)
              .maybeSingle();

            if (institutionData?.institution) {
              query = query.eq('institution', institutionData.institution);
            }
          }

          const { data: institutionRequests, error: institutionError } = await query;

          if (!institutionError && institutionRequests) {
            institutionRequests.forEach((req: any) => {
              notifications.push({
                id: `institution_request_${req.id}`,
                type: 'institution_request',
                title: '새 교육원 요청',
                message: `${req.institution} - ${req.student_name}님의 요청이 등록되었습니다`,
                data: {
                  request_id: req.id,
                  institution: req.institution,
                  student_name: req.student_name,
                  student_id: req.student_id,
                  request_content: req.request_content,
                },
                timestamp: req.created_at,
                priority: 'normal',
              });
            });
          }
        }
      } catch (error) {
        logger.error('교육원 요청 조회 오류:', error);
      }
    }

    // 5. 회의 알림 (마스터 어드민은 모든 회의, 일반 사용자는 자신이 참석하는 회의만)
    if (userId && (notificationTypes.includes('all') || notificationTypes.includes('meeting'))) {
      try {
        logger.log('회의 알림 조회 시작:', {
          userId,
          isSuperAdmin,
          lastCheckedDate: lastCheckedDate.toISOString(),
        });

        const oneHourLater = new Date(now.getTime() + 60 * 60 * 1000); // 1시간 후
        const oneDayLater = new Date(now.getTime() + 24 * 60 * 60 * 1000); // 24시간 후

        // 1) 새로 예약된 회의 (최근 생성)
        let newMeetingQuery = client
          .from('meeting_reservations')
          .select(`
            *,
            meeting_rooms (
              name,
              location
            )
          `)
          .eq('status', 'confirmed')
          .gte('created_at', lastCheckedDate.toISOString())
          .gte('start_time', now.toISOString()) // 아직 시작하지 않은 회의만
          .order('created_at', { ascending: false })
          .limit(20);

        const { data: newMeetings, error: newMeetingError } = await newMeetingQuery;

        if (newMeetingError) {
          logger.error('새 회의 조회 오류:', {
            error: newMeetingError,
            userId,
            message: newMeetingError.message,
            code: newMeetingError.code,
          });
        } else {
          logger.log('새 회의 조회 결과:', {
            userId,
            count: newMeetings?.length || 0,
            meetings: newMeetings?.map((m: any) => ({
              id: m.id,
              title: m.title,
              user_id: m.user_id,
              attendees: m.attendees,
              created_at: m.created_at,
              start_time: m.start_time,
            })),
          });

          if (newMeetings && newMeetings.length > 0) {
            newMeetings.forEach((meeting: any) => {
              // 참석자 확인 함수 (문자열, 배열, JSON 모두 처리)
              const isUserAttendee = (attendeesValue: any, creatorUserId: string, checkUserId: string): boolean => {
                // 생성자인 경우
                if (creatorUserId === checkUserId) {
                  return true;
                }
                
                if (!attendeesValue) return false;
                
                // 문자열인 경우
                if (typeof attendeesValue === 'string') {
                  try {
                    // JSON 문자열인지 시도
                    const parsed = JSON.parse(attendeesValue);
                    if (Array.isArray(parsed)) {
                      return parsed.includes(checkUserId) || parsed.some((a: any) => 
                        (typeof a === 'string' && a === checkUserId) ||
                        (typeof a === 'object' && a.id === checkUserId)
                      );
                    }
                  } catch {
                    // JSON이 아니면 일반 문자열로 처리 (콤마 구분 또는 단일 값)
                    const attendeeList = attendeesValue.split(',').map((s: string) => s.trim());
                    return attendeeList.includes(checkUserId);
                  }
                }
                
                // 배열인 경우
                if (Array.isArray(attendeesValue)) {
                  return attendeesValue.includes(checkUserId) || attendeesValue.some((a: any) => 
                    (typeof a === 'string' && a === checkUserId) ||
                    (typeof a === 'object' && a.id === checkUserId)
                  );
                }
                
                return false;
              };

              // 마스터 어드민이 아니면 참석자 확인
              if (!isSuperAdmin) {
                const isAttendee = isUserAttendee(meeting.attendees, meeting.user_id, userId);
                if (!isAttendee) {
                  logger.log('회의 참석자가 아님 - 제외:', {
                    meetingId: meeting.id,
                    userId,
                    user_id: meeting.user_id,
                    attendees: meeting.attendees,
                  });
                  return; // 참석자가 아니면 건너뛰기
                }
              }

              // 마스터 어드민이거나 참석자인 경우 알림 추가
              const meetingDate = new Date(meeting.created_at);
              
              // 오늘 날짜가 지난 알림은 제외 (오늘 날짜 이후만 알림)
              if (meetingDate < todayStart) {
                logger.log('오늘 이전 회의 - 제외:', {
                  meetingId: meeting.id,
                  created_at: meeting.created_at,
                  todayStart: todayStart.toISOString(),
                });
                return;
              }
              
              const startTime = new Date(meeting.start_time);
              notifications.push({
                id: `meeting_new_${meeting.id}`,
                type: 'meeting',
                title: '새 회의 예약',
                message: `"${meeting.title}" 회의가 예약되었습니다 (${meeting.meeting_rooms?.name || '회의실'})`,
                data: {
                  reservation_id: meeting.id,
                  title: meeting.title,
                  room_name: meeting.meeting_rooms?.name,
                  room_location: meeting.meeting_rooms?.location,
                  start_time: meeting.start_time,
                  end_time: meeting.end_time,
                },
                timestamp: meeting.created_at,
                priority: 'normal',
              });
            });
          } else {
            logger.log('새 회의 알림 없음:', {
              userId,
              reason: newMeetings?.length === 0 ? '조회된 회의 없음' : 'newMeetings가 null',
              lastCheckedDate: lastCheckedDate.toISOString(),
            });
          }
        }

        // 2) 다가오는 회의 알림 (1시간 이내 시작 예정)
        let upcomingMeetingQuery = client
          .from('meeting_reservations')
          .select(`
            *,
            meeting_rooms (
              name,
              location
            )
          `)
          .eq('status', 'confirmed')
          .gte('start_time', now.toISOString())
          .lte('start_time', oneHourLater.toISOString())
          .order('start_time', { ascending: true })
          .limit(10);

        const { data: upcomingMeetings, error: upcomingError } = await upcomingMeetingQuery;

        if (upcomingError) {
          logger.error('다가오는 회의 조회 오류:', {
            error: upcomingError,
            userId,
            message: upcomingError.message,
            code: upcomingError.code,
          });
        } else {
          logger.log('다가오는 회의 조회 결과:', {
            userId,
            count: upcomingMeetings?.length || 0,
            meetings: upcomingMeetings?.map((m: any) => ({
              id: m.id,
              title: m.title,
              user_id: m.user_id,
              attendees: m.attendees,
              start_time: m.start_time,
              created_at: m.created_at,
            })),
          });

          if (upcomingMeetings && upcomingMeetings.length > 0) {
            upcomingMeetings.forEach((meeting: any) => {
              // 참석자 확인 함수
              const isUserAttendee = (attendeesValue: any, creatorUserId: string, checkUserId: string): boolean => {
                // 생성자인 경우
                if (creatorUserId === checkUserId) {
                  return true;
                }
                
                if (!attendeesValue) return false;
                
                // 문자열인 경우
                if (typeof attendeesValue === 'string') {
                  try {
                    // JSON 문자열인지 시도
                    const parsed = JSON.parse(attendeesValue);
                    if (Array.isArray(parsed)) {
                      return parsed.includes(checkUserId) || parsed.some((a: any) => 
                        (typeof a === 'string' && a === checkUserId) ||
                        (typeof a === 'object' && a.id === checkUserId)
                      );
                    }
                  } catch {
                    // JSON이 아니면 일반 문자열로 처리 (콤마 구분 또는 단일 값)
                    const attendeeList = attendeesValue.split(',').map((s: string) => s.trim());
                    return attendeeList.includes(checkUserId);
                  }
                }
                
                // 배열인 경우
                if (Array.isArray(attendeesValue)) {
                  return attendeesValue.includes(checkUserId) || attendeesValue.some((a: any) => 
                    (typeof a === 'string' && a === checkUserId) ||
                    (typeof a === 'object' && a.id === checkUserId)
                  );
                }
                
                return false;
              };

              // 마스터 어드민이 아니면 참석자 확인
              if (!isSuperAdmin) {
                const isAttendee = isUserAttendee(meeting.attendees, meeting.user_id, userId);
                if (!isAttendee) {
                  logger.log('회의 참석자가 아님 - 제외:', {
                    meetingId: meeting.id,
                    userId,
                    user_id: meeting.user_id,
                    attendees: meeting.attendees,
                  });
                  return; // 참석자가 아니면 건너뛰기
                }
              }

              // 마스터 어드민이거나 참석자인 경우 알림 추가
              const startTime = new Date(meeting.start_time);
              const minutesUntilStart = Math.floor((startTime.getTime() - now.getTime()) / (60 * 1000));
              
              // 마지막 확인 이후에 이미 알림을 보낸 회의는 제외
              const meetingCreatedAt = new Date(meeting.created_at);
              if (meetingCreatedAt > lastCheckedDate) {
                // 새로 생성된 회의는 위에서 이미 처리됨
                logger.log('새로 생성된 회의 - 제외 (이미 처리됨):', {
                  meetingId: meeting.id,
                  created_at: meeting.created_at,
                });
                return;
              }

              // 오늘 날짜가 지난 알림은 제외 (오늘 날짜 이후만 알림)
              const meetingStartDate = new Date(meeting.start_time);
              if (meetingStartDate < todayStart) {
                logger.log('오늘 이전 회의 - 제외:', {
                  meetingId: meeting.id,
                  start_time: meeting.start_time,
                  todayStart: todayStart.toISOString(),
                });
                return;
              }

              notifications.push({
                id: `meeting_upcoming_${meeting.id}`,
                type: 'meeting',
                title: '회의 시작 예정',
                message: `${minutesUntilStart}분 후 "${meeting.title}" 회의가 시작됩니다 (${meeting.meeting_rooms?.name || '회의실'})`,
                data: {
                  reservation_id: meeting.id,
                  title: meeting.title,
                  room_name: meeting.meeting_rooms?.name,
                  room_location: meeting.meeting_rooms?.location,
                  start_time: meeting.start_time,
                  end_time: meeting.end_time,
                  minutes_until_start: minutesUntilStart,
                },
                timestamp: meeting.start_time,
                priority: minutesUntilStart <= 15 ? 'high' : 'normal',
              });
            });
          } else {
            logger.log('다가오는 회의 알림 없음:', {
              userId,
              reason: upcomingMeetings?.length === 0 ? '조회된 회의 없음' : 'upcomingMeetings가 null',
            });
          }
        }
      } catch (error) {
        logger.error('회의 알림 조회 오류:', error);
      }
    }

    // 타임스탬프 기준 정렬 (최신순)
    notifications.sort((a, b) => {
      const timeA = new Date(a.timestamp).getTime();
      const timeB = new Date(b.timestamp).getTime();
      return timeB - timeA;
    });

    logger.log('알림 조회 완료:', {
      userId,
      email,
      isSuperAdmin,
      notificationCount: notifications.length,
      types: notificationTypes,
      hasUserId: !!userId,
      hasEmail: !!email,
    });

    return NextResponse.json({
      success: true,
      notifications,
      count: notifications.length,
      last_checked: now.toISOString(),
      user: {
        id: userId || null,
        email: email || null,
        is_super_admin: isSuperAdmin,
        name: userName || null,
      },
    });
  } catch (error) {
    logger.error('알림 조회 중 예외 발생:', error);
    return NextResponse.json({ 
      error: '서버 오류가 발생했습니다.',
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 });
  }
}

// OPTIONS: CORS preflight 요청 처리 (Electron용)
export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, {
    status: 200,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}

