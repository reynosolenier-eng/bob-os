import { NextResponse } from "next/server";
import { requireAuth, loadAllData } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const err = await requireAuth();
  if (err) return err;
  const data = await loadAllData();
  await prisma.auditLog.create({
    data: { actor: "lenny", action: "exported", payload: JSON.stringify({ counts: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0])) }) },
  });
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="bob-backup-${new Date().toISOString().slice(0, 10)}.json"` },
  });
}
