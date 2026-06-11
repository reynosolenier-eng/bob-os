import { NextRequest, NextResponse } from "next/server";
import { requireAuth, ser } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const err = await requireAuth(); if (err) return err;
  const { id } = await params;
  const b = await req.json();
  const r = await prisma.specialist.update({
    where: { id },
    data: {
      name: b.name,
      trade: b.trade || null,
      phone: b.phone || null,
      profileStatus: b.profileStatus || "incomplete",
      onboarding: b.onboarding || "applied",
      nextAction: b.nextAction || null,
      notes: b.notes || null,
    },
  });
  return NextResponse.json(ser(r));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const err = await requireAuth(); if (err) return err;
  const { id } = await params;
  await prisma.specialist.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
