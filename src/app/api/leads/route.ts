import { NextRequest, NextResponse } from "next/server";
import { requireAuth, ser } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const err = await requireAuth(); if (err) return err;
  return NextResponse.json(ser(await prisma.lead.findMany({ orderBy: { createdAt: "desc" } })));
}

export async function POST(req: NextRequest) {
  const err = await requireAuth(); if (err) return err;
  const b = await req.json();
  const r = await prisma.lead.create({
    data: {
      id: crypto.randomUUID(),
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
  return NextResponse.json(ser(r), { status: 201 });
}
