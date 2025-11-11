#!/usr/bin/env ts-node
import "dotenv/config";
import { supabaseAdmin } from "../src/lib/supabase";

async function main() {
  if (!supabaseAdmin) {
    console.error("supabaseAdmin client is not available. Check SUPABASE_SERVICE_ROLE_KEY.");
    process.exit(1);
  }

  const now = new Date().toISOString();

  const targetNames = ["조민서", "김정현"];

  const { error: deleteError } = await supabaseAdmin
    .from("customers")
    .delete()
    .in("customer_name", targetNames);

  if (deleteError) {
    console.error("Failed to delete existing temp customers:", deleteError);
    process.exit(1);
  }

  const tempCustomers = [
    {
      branch: "에듀바이저스",
      team: "4팀",
      manager: "김정현",
      customer_type: "계약고객",
      course_type: "학점은행제",
      detail_course: "임시과정",
      institution: "임시기관",
      customer_name: "박서연",
      contact: "",
      education: "고등학교 졸업",
      region: "서울",
      sub_region: null,
      practice_scheduled_date: null,
      payment_date: now.split("T")[0],
      class_start_date: null,
      student_id: null,
      payment_amount: 0,
      commission: 0,
      subject_theory_count: 0,
      subject_face_to_face_count: 0,
      subject_practice_count: 0,
      inflow_path: "기타",
      notes: "임시 데이터 (자동 삽입)",
      created_at: now,
      updated_at: now,
    },
    {
      branch: "에듀바이저스",
      team: "4팀",
      manager: "조민서",
      customer_type: "계약고객",
      course_type: "학점은행제",
      detail_course: "임시과정",
      institution: "임시기관",
      customer_name: "장윤희",
      contact: "",
      education: "고등학교 졸업",
      region: "서울",
      sub_region: null,
      practice_scheduled_date: null,
      payment_date: now.split("T")[0],
      class_start_date: null,
      student_id: null,
      payment_amount: 0,
      commission: 0,
      subject_theory_count: 0,
      subject_face_to_face_count: 0,
      subject_practice_count: 0,
      inflow_path: "기타",
      notes: "임시 데이터 (자동 삽입)",
      created_at: now,
      updated_at: now,
    },
  ];

  const { data, error } = await supabaseAdmin
    .from("customers")
    .insert(tempCustomers)
    .select("*");

  if (error) {
    console.error("Failed to insert temp customers:", error);
    process.exit(1);
  }

  console.log("Inserted temp customers:", data?.map((row) => row.customer_name));
}

main().catch((err) => {
  console.error("Unexpected error:", err);
  process.exit(1);
});

