import { NextRequest, NextResponse } from "next/server";
import { requireAuth, ser } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const err = await requireAuth(); if (err) return err;
  const { id } = await params;
  const b = await req.json();
  const r = await prisma.invoice.update({
    where: { id },
    data: {
      customerId: b.customerId || null,
      jobId: b.jobId || null,
      invoiceNumber: b.invoiceNumber || null,
      amount: Number(b.amount) || 0,
      amountPaid: Number(b.amountPaid) || 0,
      dueDate: b.dueDate ? new Date(b.dueDate) : null,
      status: b.status || "sent",
      notes: b.notes || null,
    },
  });
  return NextResponse.json(ser(r));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const err = await requireAuth(); if (err) return err;
  const { id } = await params;
  await prisma.auditLog.create({ data: { actor: "lenny", action: "deleted", payload: JSON.stringify({ entity: "invoice", id }) } });
  await prisma.invoice.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
