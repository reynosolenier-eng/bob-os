import { getServerSession } from "next-auth";
import { authOptions } from "./auth";
import { NextResponse } from "next/server";
import { prisma } from "./prisma";

export async function requireAuth() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return null;
}

// Serialize a Prisma record (converts Date → ISO string).
export function ser<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

export async function loadAllData() {
  const [customers, jobs, invoices, leads, followups, memories, approvals, specialists] =
    await Promise.all([
      prisma.customer.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.job.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.invoice.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.lead.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.followUp.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.memoryItem.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.approvalItem.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.specialist.findMany({ orderBy: { createdAt: "desc" } }),
    ]);

  // messages table may not exist until prisma db push is run — fail gracefully
  let messages: unknown[] = [];
  try {
    messages = await prisma.message.findMany({ orderBy: { receivedAt: "desc" }, take: 200 });
  } catch { /* table not yet migrated */ }

  return ser({ customers, jobs, invoices, leads, followups, memories, approvals, specialists, messages });
}
