import { NextRequest, NextResponse } from "next/server";
import { requireAuth, ser } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const err = await requireAuth(); if (err) return err;
  const { id } = await params;
  const b = await req.json();
  const r = await prisma.approvalItem.update({
    where: { id },
    data: {
      type: b.type || "text",
      recipient: b.recipient,
      subject: b.subject || null,
      body: b.body,
      status: b.status || "pending",
    },
  });
  if (b.status === "approved" || b.status === "rejected") {
    await prisma.auditLog.create({
      data: { actor: "lenny", action: b.status, payload: JSON.stringify({ approvalId: id, type: r.type, recipient: r.recipient }) },
    });
  }
  return NextResponse.json(ser(r));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const err = await requireAuth(); if (err) return err;
  const { id } = await params;
  await prisma.approvalItem.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
