#!/usr/bin/env node

/**
 * Quick helper to inspect user_permissions for a specific user.
 * Usage: node scripts/check-permissions.js "User Name"
 */

require("dotenv/config");
const { createClient } = require("@supabase/supabase-js");

const [, , targetName] = process.argv;

if (!targetName) {
  console.error('Usage: node scripts/check-permissions.js "User Name"');
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !key) {
  console.error("Missing Supabase credentials. Please set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or anon key).");
  process.exit(1);
}

const supabase = createClient(url, key);

const run = async () => {
  const { data: users, error: usersError } = await supabase
    .from("users")
    .select("id, name, branch, team, is_admin, is_super_admin");

  if (usersError) {
    console.error("Failed to fetch users:", usersError);
    process.exit(1);
  }

  const targetUser = users.find((u) => u.name === targetName);

  if (!targetUser) {
    console.error(`User "${targetName}" not found.`);
    process.exit(1);
  }

  const { data: permission, error: permissionError } = await supabase
    .from("user_permissions")
    .select("*")
    .eq("user_id", targetUser.id)
    .single();

  if (permissionError && permissionError.code !== "PGRST116") {
    console.error("Failed to fetch user permission:", permissionError);
    process.exit(1);
  }

  console.log("User info:", targetUser);
  console.log("Permission record:", permission);

  if (permission?.accessible_user_ids?.length) {
    const { data: accessibleUsers, error: accessibleUsersError } = await supabase
      .from("users")
      .select("id, name")
      .in("id", permission.accessible_user_ids);

    if (accessibleUsersError) {
      console.error("Failed to fetch accessible users:", accessibleUsersError);
    } else {
      console.log("Accessible users:", accessibleUsers);
    }
  }
};

run()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });


