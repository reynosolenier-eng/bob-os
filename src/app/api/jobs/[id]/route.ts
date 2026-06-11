import { NextRequest, NextResponse } from "next/server";
import { requireAuth, ser } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const err = await requireAuth(); if (err) return err;
  const { id } = await params;
  const b = await req.json();
  const r = await prisma.job.update({
    where: { id },
    data: {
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
    },
  });
  await prisma.event.create({ data: { entityType: "job", entityId: id, customerId: b.customerId || null, label: `Job updated — ${r.title}` } });
  return NextResponse.json(ser(r));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const err = await requireAuth(); if (err) return err;
  const { id } = await params;
  await prisma.auditLog.create({ data: { actor: "lenny", action: "deleted", payload: JSON.stringify({ entity: "job", id }) } });
  await prisma.job.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
