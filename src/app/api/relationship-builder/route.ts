import { NextResponse } from "next/server";
import { requireAuth, loadAllData } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";
import { matchCustomer, normName } from "@/lib/engine";
import type { BobData } from "@/lib/types";

export async function POST() {
  const err = await requireAuth();
  if (err) return err;

  const raw = await loadAllData() as unknown as BobData;
  let linked = 0;
  type Unlinkable = { id: string; customerId?: string | null; address?: string | null; unlinkedName?: string | null };

  // jobs
  for (const j of raw.jobs as unknown as Unlinkable[]) {
    if (j.customerId) continue;
    const m = matchCustomer(raw, j.unlinkedName || undefined) ||
      (j.address ? raw.customers.find((c) => c.address && normName(c.address) === normName(j.address!)) : null);
    if (m) {
      await prisma.job.update({ where: { id: j.id }, data: { customerId: m.id } });
      linked++;
    }
  }

  // invoices
  for (const i of raw.invoices as unknown as Unlinkable[]) {
    if (i.customerId) continue;
    const m = matchCustomer(raw, i.unlinkedName || undefined);
    if (m) {
      await prisma.invoice.update({ where: { id: i.id }, data: { customerId: m.id } });
      linked++;
    }
  }

  // followups
  for (const f of raw.followups as unknown as Unlinkable[]) {
    if (f.customerId) continue;
    const m = matchCustomer(raw, f.unlinkedName || undefined);
    if (m) {
      await prisma.followUp.update({ where: { id: f.id }, data: { customerId: m.id } });
      linked++;
    }
  }

  return NextResponse.json({ linked });
}
