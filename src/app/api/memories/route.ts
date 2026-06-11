import { NextRequest, NextResponse } from "next/server";
import { requireAuth, ser } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const err = await requireAuth(); if (err) return err;
  return NextResponse.json(ser(await prisma.memoryItem.findMany({ orderBy: { createdAt: "desc" } })));
}

export async function POST(req: NextRequest) {
  const err = await requireAuth(); if (err) return err;
  const b = await req.json();
  const r = await prisma.memoryItem.create({
    data: {
      id: crypto.randomUUID(),
      category: b.category || "note",
      title: b.title,
      content: b.content,
      importance: b.importance || "medium",
      source: "manual",
    },
  });
  return NextResponse.json(ser(r), { status: 201 });
}
