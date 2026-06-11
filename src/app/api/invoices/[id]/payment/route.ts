import { NextRequest, NextResponse } from "next/server";
import { requireAuth, ser } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const err = await requireAuth(); if (err) return err;
  const { id } = await params;
  const { amount } = await req.json() as { amount: number };
  if (!amount || amount <= 0) return NextResponse.json({ error: "Invalid amount" }, { status: 400 });

  const inv = await prisma.invoice.findUnique({ where: { id } });
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const newPaid = (Number(inv.amountPaid) || 0) + amount;
  const newStatus = newPaid >= Number(inv.amount) ? "paid" : "partial";
  const r = await prisma.invoice.update({
    where: { id },
    data: { amountPaid: newPaid, status: newStatus },
  });
  await prisma.event.create({
    data: {
      entityType: "invoice",
      entityId: id,
      customerId: inv.customerId,
      label: newStatus === "paid" ? `Invoice #${inv.invoiceNumber || "—"} paid — $${inv.amount}` : `Partial payment on #${inv.invoiceNumber || "—"} — $${amount}`,
    },
  });
  await prisma.auditLog.create({
    data: { actor: "lenny", action: "approved", payload: JSON.stringify({ entity: "payment", invoiceId: id, amount }) },
  });
  return NextResponse.json(ser(r));
}
