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

    // email이 제공되었지만 user_id가 없으면 이메일로 사용자 ID 조회
    if (!userId && email) {
      try {
        logger.log('이메일로 사용자 ID 조회:', { email });
        const { data: userData, error: userError } = await client
          .from('users')
          .select('id')
          .eq('email', email)
          .single();

        if (userError || !userData) {
          logger.error('이메일로 사용자 조회 실패:', { email, error: userError });
        } else {
          userId = userData.id;
          logger.log('사용자 ID 조회 성공:', { email, userId });
        }
      } catch (error) {
        logger.error('이메일로 사용자 ID 조회 중 예외:', error);
      }
    }

    const notifications: any[] = [];
    const now = new Date();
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

    // 1. 고객 수정 내역 알림 (관리자용)
    if (notificationTypes.includes('all') || notificationTypes.includes('customer_edit')) {
      try {
        const editLogs = await getCustomerEditLogs(undefined, 50);
        const newEditLogs = editLogs.filter(log => {
          const editedAt = log.edited_at ? new Date(log.edited_at) : null;
          return editedAt && editedAt > lastCheckedDate;
        });

        newEditLogs.forEach(log => {
          const editedFields = log.edited_fields || {};
          const fieldCount = Object.keys(editedFields).length;
          
          notifications.push({
            id: `customer_edit_${log.id}`,
            type: 'customer_edit',
            title: '고객 정보 수정',
            message: `${log.edited_by_name}님이 고객 정보를 수정했습니다 (${fieldCount}개 필드 변경)`,
            data: {
              customer_id: log.customer_id,
              edited_by: log.edited_by_name,
              edited_fields: Object.keys(editedFields),
              edited_at: log.edited_at,
            },
            timestamp: log.edited_at || log.created_at,
            priority: 'normal',
          });
        });
      } catch (error) {
        logger.error('고객 수정 내역 조회 오류:', error);
      }
    }

    // 2. 업무협조 요청 알림
    if (userId && (notificationTypes.includes('all') || notificationTypes.includes('work_cooperation'))) {
      try {
        logger.log('업무협조 요청 알림 조회 시작:', {
          userId,
          lastCheckedDate: lastCheckedDate.toISOString(),
        });

        // 디버깅: 실제 DB에 있는 요청 확인 (조건 없이)
        const { data: allRequests, error: debugError } = await client
          .from('work_cooperation_requests')
          .select('id, recipient_id, status, created_at, title')
          .eq('recipient_id', userId)
          .limit(10);
        
        logger.log('업무협조 요청 디버깅 - 모든 요청 (조건 없이):', {
          userId,
          totalCount: allRequests?.length || 0,
          requests: allRequests?.map((r: any) => ({
            id: r.id,
            title: r.title,
            recipient_id: r.recipient_id,
            status: r.status,
            created_at: r.created_at,
            isPending: r.status === 'pending',
            isAfterLastChecked: new Date(r.created_at) > lastCheckedDate,
          })),
        });

        // 업무협조 요청 조회: pending 상태이고 recipient_id가 일치하는 요청
        // lastChecked가 없거나 너무 오래된 경우, 최근 24시간 내의 모든 pending 요청 조회
        // lastChecked가 있는 경우, 해당 시간 이후의 요청만 조회
        let workQuery = client
          .from('work_cooperation_requests')
          .select('*, requester:users!work_cooperation_requests_requester_id_fkey(name)')
          .eq('recipient_id', userId)
          .eq('status', 'pending')
          .order('created_at', { ascending: false })
          .limit(20);
        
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

    // 3. 상담 요청 알림
    if (userId && (notificationTypes.includes('all') || notificationTypes.includes('sales_consultation'))) {
      try {
        const { data: consultations, error: consultError } = await client
          .from('sales_consultations')
          .select('*, customer:customers(customer_name)')
          .eq('status', 'pending')
          .gte('created_at', lastCheckedDate.toISOString())
          .order('created_at', { ascending: false })
          .limit(20);

        if (!consultError && consultations) {
          consultations.forEach((consult: any) => {
            notifications.push({
              id: `sales_consultation_${consult.id}`,
              type: 'sales_consultation',
              title: '새 상담 요청',
              message: `${consult.customer?.customer_name || '고객'}님의 상담 요청이 등록되었습니다`,
              data: {
                consultation_id: consult.id,
                customer_name: consult.customer?.customer_name,
                inquiry_type: consult.inquiry_type,
              },
              timestamp: consult.created_at,
              priority: 'normal',
            });
          });
        }
      } catch (error) {
        logger.error('상담 요청 조회 오류:', error);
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

    // 5. 회의 알림 (다가오는 회의 및 새 예약)
    if (userId && (notificationTypes.includes('all') || notificationTypes.includes('meeting'))) {
      try {
        const oneHourLater = new Date(now.getTime() + 60 * 60 * 1000); // 1시간 후
        const oneDayLater = new Date(now.getTime() + 24 * 60 * 60 * 1000); // 24시간 후

        // 1) 새로 예약된 회의 (최근 30분 이내 생성)
        const { data: newMeetings, error: newMeetingError } = await client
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

        if (!newMeetingError && newMeetings) {
          newMeetings.forEach((meeting: any) => {
            // 참석자 확인 (attendees 필드에 사용자 이름이 포함되어 있는지)
            const attendees = meeting.attendees || '';
            const isAttendee = attendees.includes(userId) || meeting.user_id === userId;

            if (isAttendee) {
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
            }
          });
        }

        // 2) 다가오는 회의 알림 (1시간 이내 시작 예정)
        const { data: upcomingMeetings, error: upcomingError } = await client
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

        if (!upcomingError && upcomingMeetings) {
          upcomingMeetings.forEach((meeting: any) => {
            // 참석자 확인
            const attendees = meeting.attendees || '';
            const isAttendee = attendees.includes(userId) || meeting.user_id === userId;

            if (isAttendee) {
              const startTime = new Date(meeting.start_time);
              const minutesUntilStart = Math.floor((startTime.getTime() - now.getTime()) / (60 * 1000));
              
              // 마지막 확인 이후에 이미 알림을 보낸 회의는 제외
              const meetingCreatedAt = new Date(meeting.created_at);
              if (meetingCreatedAt > lastCheckedDate) {
                // 새로 생성된 회의는 위에서 이미 처리됨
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
            }
          });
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

