import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cron-auth";
import { runReminders } from "@/lib/reminders";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function handle(request: Request) {
  if (!isCronAuthorized(request.headers, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const summary = await runReminders();
  return NextResponse.json(summary);
}

export { handle as GET, handle as POST };
