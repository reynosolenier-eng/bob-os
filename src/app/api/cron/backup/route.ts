import { NextRequest, NextResponse } from "next/server";
import { loadAllData } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

// Vercel sends Authorization: Bearer ${CRON_SECRET} on all cron invocations.
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (process.env.CRON_SECRET && auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const data = await loadAllData();
  const payload = JSON.stringify(data);
  const counts = Object.fromEntries(
    Object.entries(data).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0])
  );
  const total = Object.values(counts).reduce((a: number, b) => a + (b as number), 0);

  await prisma.backupSnapshot.create({
    data: { size: total, payload },
  });

  await prisma.auditLog.create({
    data: {
      actor: "system",
      action: "nightly_backup",
      payload: JSON.stringify({ counts, total }),
    },
  });

  return NextResponse.json({ ok: true, records: total, counts });
}
