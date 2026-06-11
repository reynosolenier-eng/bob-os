import { NextRequest, NextResponse } from "next/server";
import { requireAuth, ser } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const err = await requireAuth(); if (err) return err;
  return NextResponse.json(ser(await prisma.customer.findMany({ orderBy: { createdAt: "desc" } })));
}

export async function POST(req: NextRequest) {
  const err = await requireAuth(); if (err) return err;
  const b = await req.json();
  const r = await prisma.customer.create({
    data: {
      id: crypto.randomUUID(),
      name: b.name,
      phone: b.phone || null,
      email: b.email || null,
      address: b.address || null,
      tags: b.tags || null,
      notes: b.notes || null,
      source: "manual",
    },
  });
  await prisma.event.create({ data: { entityType: "customer", entityId: r.id, customerId: r.id, label: "Customer added" } });
  return NextResponse.json(ser(r), { status: 201 });
}
