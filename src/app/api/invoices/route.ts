import { NextRequest, NextResponse } from "next/server";
import { requireAuth, ser } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const err = await requireAuth(); if (err) return err;
  return NextResponse.json(ser(await prisma.invoice.findMany({ orderBy: { createdAt: "desc" } })));
}

export async function POST(req: NextRequest) {
  const err = await requireAuth(); if (err) return err;
  const b = await req.json();
  const r = await prisma.invoice.create({
    data: {
      id: crypto.randomUUID(),
      customerId: b.customerId || null,
      jobId: b.jobId || null,
      invoiceNumber: b.invoiceNumber || null,
      amount: Number(b.amount) || 0,
      amountPaid: Number(b.amountPaid) || 0,
      dueDate: b.dueDate ? new Date(b.dueDate) : null,
      status: b.status || "sent",
      notes: b.notes || null,
      source: "manual",
    },
  });
  await prisma.event.create({ data: { entityType: "invoice", entityId: r.id, customerId: b.customerId || null, label: `Invoice #${r.invoiceNumber || "—"} created — $${r.amount}` } });
  return NextResponse.json(ser(r), { status: 201 });
}
