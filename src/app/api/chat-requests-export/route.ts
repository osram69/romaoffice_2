import { NextRequest, NextResponse } from "next/server";
import { STAFF_SESSION_COOKIE, getStaffUser } from "@/lib/staff-auth";
import { chatRequestsCsv } from "@/lib/chat-log";
import { exportChatRequests, parseChatFilters } from "@/lib/chat-log-admin";
import { logSafeError } from "@/lib/safe-log";

// CSV of the assistant's request log, admin only, with the same filters as the admin page.
export async function GET(req: NextRequest) {
  const user = await getStaffUser(req.cookies.get(STAFF_SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (user.role !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  try {
    const rows = await exportChatRequests(parseChatFilters(Object.fromEntries(req.nextUrl.searchParams)));
    // BOM so that Excel opens the accents correctly.
    return new NextResponse("\uFEFF" + chatRequestsCsv(rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="richieste-assistente.csv"', "Cache-Control": "private, no-store" } });
  } catch (error) {
    logSafeError("Chat requests export failed", error);
    return NextResponse.json({ error: "export-failed" }, { status: 500 });
  }
}
