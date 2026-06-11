import { NextRequest, NextResponse } from "next/server";
import { requireAuth, ser } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const err = await requireAuth(); if (err) return err;
  const { id } = await params;
  const b = await req.json();
  const r = await prisma.customer.update({
    where: { id },
    data: { name: b.name, phone: b.phone || null, email: b.email || null, address: b.address || null, tags: b.tags || null, notes: b.notes || null },
  });
  await prisma.event.create({ data: { entityType: "customer", entityId: id, customerId: id, label: "Customer updated" } });
  return NextResponse.json(ser(r));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const err = await requireAuth(); if (err) return err;
  const { id } = await params;
  await prisma.auditLog.create({ data: { actor: "lenny", action: "deleted", payload: JSON.stringify({ entity: "customer", id }) } });
  await prisma.customer.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
