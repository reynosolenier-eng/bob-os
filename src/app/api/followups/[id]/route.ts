import { NextRequest, NextResponse } from "next/server";
import { requireAuth, ser } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const err = await requireAuth(); if (err) return err;
  const { id } = await params;
  const b = await req.json();
  const r = await prisma.followUp.update({
    where: { id },
    data: {
      customerId: b.customerId || null,
      dueDate: b.dueDate ? new Date(b.dueDate) : null,
      priority: b.priority || "medium",
      message: b.message,
      status: b.status || "pending",
    },
  });
  return NextResponse.json(ser(r));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const err = await requireAuth(); if (err) return err;
  const { id } = await params;
  await prisma.followUp.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
