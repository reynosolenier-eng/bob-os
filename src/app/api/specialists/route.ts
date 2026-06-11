import { NextRequest, NextResponse } from "next/server";
import { requireAuth, ser } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const err = await requireAuth(); if (err) return err;
  return NextResponse.json(ser(await prisma.specialist.findMany({ orderBy: { createdAt: "desc" } })));
}

export async function POST(req: NextRequest) {
  const err = await requireAuth(); if (err) return err;
  const b = await req.json();
  const r = await prisma.specialist.create({
    data: {
      id: crypto.randomUUID(),
      name: b.name,
      trade: b.trade || null,
      phone: b.phone || null,
      profileStatus: b.profileStatus || "incomplete",
      onboarding: b.onboarding || "applied",
      nextAction: b.nextAction || null,
      notes: b.notes || null,
      source: "manual",
    },
  });
  return NextResponse.json(ser(r), { status: 201 });
}
