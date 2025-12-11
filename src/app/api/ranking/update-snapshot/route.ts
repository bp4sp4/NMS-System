import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { logger } from "@/lib/logger";

// 서버 측 Supabase 클라이언트 (서비스 역할 키 사용)
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

export async function POST(request: NextRequest) {
  try {
    const { year, month } = await request.json();

    if (!year || !month) {
      return NextResponse.json(
        { error: "년도와 월이 필요합니다." },
        { status: 400 }
      );
    }

    logger.log(`랭킹 스냅샷 업데이트 시작: ${year}년 ${month}월`);

    // 해당 년월의 시작일과 종료일 계산 (UTC 기준)
    // 시작일: YYYY-MM-01T00:00:00.000Z
    const startDate = `${year}-${String(month).padStart(2, '0')}-01T00:00:00.000Z`;
    // 종료일: 해당 월의 마지막 날 23:59:59.999Z
    const lastDay = new Date(year, month, 0).getDate();
    const endDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}T23:59:59.999Z`;

    logger.log("스냅샷 업데이트 - 날짜 범위:", { startDate, endDate, year, month });

    // customers 테이블에서 해당 년월 데이터 조회
    const { data: customersData, error: customersError } = await supabaseAdmin
      .from("customers")
      .select("*")
      .eq("status", "등록완료")
      .gte("created_at", startDate)
      .lte("created_at", endDate)
      .order("created_at", { ascending: false });

    logger.log("스냅샷 업데이트 - 조회된 데이터:", {
      count: customersData?.length || 0,
      year,
      month,
      startDate,
      endDate,
      sampleData: customersData?.slice(0, 3).map(item => ({
        customer_name: item.customer_name,
        student_id: item.student_id,
        created_at: item.created_at,
        payment_amount: item.payment_amount
      }))
    });

    if (customersError) {
      logger.error("고객 데이터 조회 오류:", customersError);
      return NextResponse.json(
        { error: "고객 데이터를 조회할 수 없습니다." },
        { status: 500 }
      );
    }

    // 담당자별 통계 계산
    const managerStats = new Map<
      string,
      {
        team: string;
        manager: string;
        totalPaymentAmount: number;
        totalCommission: number;
        customerCount: number;
      }
    >();

    // 팀별 통계 계산
    const teamStats = new Map<
      string,
      {
        totalPaymentAmount: number;
        totalCommission: number;
        customerCount: number;
      }
    >();

    customersData?.forEach((item) => {
      // 담당자별 통계
      const managerKey = item.manager;
      if (!managerStats.has(managerKey)) {
        managerStats.set(managerKey, {
          team: item.team,
          manager: item.manager,
          totalPaymentAmount: 0,
          totalCommission: 0,
          customerCount: 0,
        });
      }
      const managerStat = managerStats.get(managerKey)!;
      managerStat.totalPaymentAmount += item.payment_amount || 0;
      managerStat.totalCommission += item.commission || 0;
      managerStat.customerCount += 1;

      // 팀별 통계
      const teamKey = item.team;
      if (!teamStats.has(teamKey)) {
        teamStats.set(teamKey, {
          totalPaymentAmount: 0,
          totalCommission: 0,
          customerCount: 0,
        });
      }
      const teamStat = teamStats.get(teamKey)!;
      teamStat.totalPaymentAmount += item.payment_amount || 0;
      teamStat.totalCommission += item.commission || 0;
      teamStat.customerCount += 1;
    });

    // 사용자 아바타 정보 가져오기
    const managerNames = Array.from(managerStats.keys());
    const { data: usersData, error: usersError } = await supabaseAdmin
      .from("users")
      .select("id, name")
      .in("name", managerNames);

    if (usersError) {
      logger.error("사용자 정보 가져오기 오류:", usersError);
    }

    const userIds = usersData?.map((user) => user.id) || [];
    const { data: profilesData, error: profilesError } = await supabaseAdmin
      .from("user_profiles")
      .select("user_id, avatar")
      .in("user_id", userIds);

    if (profilesError) {
      logger.error("사용자 아바타 정보 가져오기 오류:", profilesError);
    }

    // 아바타 정보를 담당자별로 매핑
    const avatarMap = new Map<string, string>();
    usersData?.forEach((user) => {
      const profile = profilesData?.find((p) => p.user_id === user.id);
      if (user.name && profile?.avatar) {
        avatarMap.set(user.name, profile.avatar);
      }
    });

    // 담당자별 순위 계산
    const sortedIndividualData = Array.from(managerStats.values())
      .sort((a, b) => b.totalPaymentAmount - a.totalPaymentAmount)
      .map((item, index) => ({
        rank: index + 1,
        manager: item.manager,
        team: item.team,
        totalPaymentAmount: item.totalPaymentAmount,
        totalCommission: item.totalCommission,
        customerCount: item.customerCount,
        managerAvatar: avatarMap.get(item.manager) || null,
      }));

    // 팀별 순위 계산
    const sortedTeamData = Array.from(teamStats.entries())
      .map(([team, stats]) => ({
        rank: 0,
        team,
        ...stats,
      }))
      .sort((a, b) => b.totalPaymentAmount - a.totalPaymentAmount)
      .map((item, index) => ({
        ...item,
        rank: index + 1,
      }));

    // 개인 랭킹 스냅샷 저장
    const individualSnapshots = sortedIndividualData.map((item) => ({
      year,
      month,
      manager_name: item.manager,
      branch: item.team,
      team: item.team,
      rank_position: item.rank,
      total_payment_amount: item.totalPaymentAmount,
      total_commission: item.totalCommission,
      customer_count: item.customerCount,
      manager_avatar: item.managerAvatar || null,
    }));

    const { error: individualError } = await supabaseAdmin
      .from("monthly_ranking_snapshots")
      .upsert(individualSnapshots, {
        onConflict: "year,month,manager_name",
        ignoreDuplicates: false,
      });

    if (individualError) {
      logger.error("개인 랭킹 스냅샷 저장 오류:", individualError);
      return NextResponse.json(
        { error: "개인 랭킹 스냅샷 저장에 실패했습니다." },
        { status: 500 }
      );
    }

    // 팀 랭킹 스냅샷 저장
    const teamSnapshots = sortedTeamData.map((item) => ({
      year,
      month,
      branch: item.team,
      rank_position: item.rank,
      total_payment_amount: item.totalPaymentAmount,
      total_commission: item.totalCommission,
      customer_count: item.customerCount,
    }));

    const { error: teamError } = await supabaseAdmin
      .from("monthly_branch_ranking_snapshots")
      .upsert(teamSnapshots, {
        onConflict: "year,month,branch",
        ignoreDuplicates: false,
      });

    if (teamError) {
      logger.error("팀 랭킹 스냅샷 저장 오류:", teamError);
      return NextResponse.json(
        { error: "팀 랭킹 스냅샷 저장에 실패했습니다." },
        { status: 500 }
      );
    }

    logger.log(
      `${year}년 ${month}월 랭킹 스냅샷 업데이트 완료: 개인 ${sortedIndividualData.length}개, 팀 ${sortedTeamData.length}개`
    );

    return NextResponse.json({
      success: true,
      individualCount: sortedIndividualData.length,
      teamCount: sortedTeamData.length,
    });
  } catch (error) {
    logger.error("랭킹 스냅샷 업데이트 오류:", error);
    return NextResponse.json(
      { error: "서버 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
