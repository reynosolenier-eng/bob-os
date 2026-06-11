import { NextRequest, NextResponse } from "next/server";
import { requireAuth, ser } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const err = await requireAuth(); if (err) return err;
  return NextResponse.json(ser(await prisma.job.findMany({ orderBy: { createdAt: "desc" } })));
}

export async function POST(req: NextRequest) {
  const err = await requireAuth(); if (err) return err;
  const b = await req.json();
  const r = await prisma.job.create({
    data: {
      id: crypto.randomUUID(),
      customerId: b.customerId || null,
      title: b.title,
      address: b.address || null,
      scope: b.scope || null,
      status: b.status || "scheduled",
      startDate: b.startDate ? new Date(b.startDate) : null,
      dueDate: b.dueDate ? new Date(b.dueDate) : null,
      crew: b.crew || null,
      amount: b.amount ? Number(b.amount) : null,
      paymentStatus: b.paymentStatus || "unpaid",
      nextAction: b.nextAction || null,
      blockers: b.blockers || null,
      source: "manual",
    },
  });
  await prisma.event.create({ data: { entityType: "job", entityId: r.id, customerId: b.customerId || null, label: `Job created — ${r.title}` } });
  return NextResponse.json(ser(r), { status: 201 });
}
