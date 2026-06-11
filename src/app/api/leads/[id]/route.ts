import { NextRequest, NextResponse } from "next/server";
import { requireAuth, ser } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const err = await requireAuth(); if (err) return err;
  const { id } = await params;
  const b = await req.json();
  const r = await prisma.lead.update({
    where: { id },
    data: {
      name: b.name,
      source: b.source || null,
      phone: b.phone || null,
      email: b.email || null,
      serviceNeeded: b.serviceNeeded || null,
      status: b.status || "new",
      estimatedValue: b.estimatedValue ? Number(b.estimatedValue) : null,
      nextFollowUp: b.nextFollowUp ? new Date(b.nextFollowUp) : null,
      notes: b.notes || null,
    },
  });
  return NextResponse.json(ser(r));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const err = await requireAuth(); if (err) return err;
  const { id } = await params;
  await prisma.lead.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
