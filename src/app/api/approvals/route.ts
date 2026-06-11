import { NextRequest, NextResponse } from "next/server";
import { requireAuth, ser } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const err = await requireAuth(); if (err) return err;
  return NextResponse.json(ser(await prisma.approvalItem.findMany({ orderBy: { createdAt: "desc" } })));
}

export async function POST(req: NextRequest) {
  const err = await requireAuth(); if (err) return err;
  const b = await req.json();
  const r = await prisma.approvalItem.create({
    data: {
      id: crypto.randomUUID(),
      type: b.type || "text",
      recipient: b.recipient,
      subject: b.subject || null,
      body: b.body,
      relatedType: b.relatedType || null,
      relatedId: b.relatedId || null,
      status: "pending",
    },
  });
  return NextResponse.json(ser(r), { status: 201 });
}
