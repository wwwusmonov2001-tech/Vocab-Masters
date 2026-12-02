import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigins = new Set([
  "https://vocabmasters.vercel.app",
  "https://vocabmasterss.vercel.app"
]);
function isAllowedOrigin(origin: string) {
  return allowedOrigins.has(origin)
    || /^https:\/\/vocabmasters-[a-z0-9-]+-teaching-masters\.vercel\.app$/.test(origin)
    || /^https:\/\/vocabmasterss-[a-z0-9-]+-teaching-masters\.vercel\.app$/.test(origin);
}
function json(body: unknown, status = 200, origin = "") {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Access-Control-Allow-Origin": isAllowedOrigin(origin) ? origin : "null",
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Content-Type": "application/json",
      "Vary": "Origin"
    }
  });
}
Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin") || "";
  if (!isAllowedOrigin(origin)) return json({ error: "Origin not allowed." }, 403, origin);
  if (req.method === "OPTIONS") return new Response("ok", {
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Vary": "Origin"
    }
  });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405, origin);
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !service) return json({ error: "Server configuration is incomplete." }, 500, origin);
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
    if (!token) return json({ error: "Missing teacher session." }, 401, origin);
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: { user: caller }, error: authError } = await admin.auth.getUser(token);
    if (authError || !caller) return json({ error: "Invalid or expired session." }, 401, origin);
    const { data: teacher, error: teacherError } = await admin.from("profiles").select("role").eq("id", caller.id).maybeSingle();
    if (teacherError) return json({ error: "Could not verify teacher permissions." }, 500, origin);
    if (teacher?.role !== "teacher") return json({ error: "Teacher access required." }, 403, origin);
    const body = await req.json().catch(() => ({}));
    const studentId = body.student_id, action = body.action;
    if (typeof studentId !== "string" || !/^[0-9a-f-]{36}$/i.test(studentId) || !["delete", "reset_password"].includes(action)) {
      return json({ error: "Invalid request." }, 400, origin);
    }
    const { data: student, error: studentError } = await admin.from("profiles").select("id, role").eq("id", studentId).maybeSingle();
    if (studentError) return json({ error: "Could not verify the student account." }, 500, origin);
    if (!student || student.role !== "student") return json({ error: "Student not found." }, 404, origin);
    if (action === "delete") {
      const { error } = await admin.auth.admin.deleteUser(studentId);
      if (error) return json({ error: error.message }, 400, origin);
      return json({ success: true }, 200, origin);
    }
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
    const random = new Uint32Array(20);
    crypto.getRandomValues(random);
    const password = Array.from(random, n => chars[n % chars.length]).join("");
    const { error } = await admin.auth.admin.updateUserById(studentId, { password });
    if (error) return json({ error: error.message }, 400, origin);
    return json({ success: true, temporary_password: password }, 200, origin);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unexpected error." }, 500, origin);
  }
});
