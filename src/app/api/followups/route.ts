import { NextRequest, NextResponse } from "next/server";
import { requireAuth, ser } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const err = await requireAuth(); if (err) return err;
  return NextResponse.json(ser(await prisma.followUp.findMany({ orderBy: { createdAt: "desc" } })));
}

export async function POST(req: NextRequest) {
  const err = await requireAuth(); if (err) return err;
  const b = await req.json();
  const r = await prisma.followUp.create({
    data: {
      id: crypto.randomUUID(),
      customerId: b.customerId || null,
      dueDate: b.dueDate ? new Date(b.dueDate) : null,
      priority: b.priority || "medium",
      message: b.message,
      status: b.status || "pending",
      source: "manual",
    },
  });
  return NextResponse.json(ser(r), { status: 201 });
}
