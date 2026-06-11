import { NextRequest, NextResponse } from "next/server";
import { requireAuth, ser } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";
import { todayStr } from "@/lib/engine";

const d = (s?: string) => (s && String(s).trim() ? new Date(String(s).slice(0, 10) + "T12:00:00Z") : null);

export async function POST(req: NextRequest) {
  const err = await requireAuth();
  if (err) return err;

  const { target, rows, opts } = await req.json() as {
    target: string;
    rows: Record<string, unknown>[];
    opts: { allowDup?: boolean; autoCreate?: boolean };
  };

  const result = { created: 0, linked: 0, autoCustomers: 0, skippedDup: 0, unlinked: 0, skippedErr: 0 };

  for (const r of rows) {
    if ((r.__errors as string[] | undefined)?.length) { result.skippedErr++; continue; }
    if (r.__dup && !opts.allowDup) { result.skippedDup++; continue; }

    try {
      if (target === "customers") {
        await prisma.customer.upsert({
          where: { id: String(r.id || crypto.randomUUID()) },
          create: {
            id: String(r.id || crypto.randomUUID()),
            externalId: r.external_id as string || null,
            name: String(r.name || "Unnamed"),
            phone: r.phone as string || null,
            email: r.email as string || null,
            address: r.address as string || null,
            tags: r.tags as string || null,
            notes: r.notes as string || null,
            source: "imported",
            createdAt: new Date(todayStr()),
          },
          update: {
            externalId: r.external_id as string || null,
            name: String(r.name || "Unnamed"),
            phone: r.phone as string || null,
            email: r.email as string || null,
            address: r.address as string || null,
            tags: r.tags as string || null,
            notes: r.notes as string || null,
          },
        });
        result.created++;
      } else if (target === "jobs") {
        const cid = r.customer_id as string | undefined;
        await prisma.job.create({
          data: {
            id: crypto.randomUUID(),
            externalId: r.external_id as string || null,
            customerId: cid || null,
            title: String(r.title || "Untitled"),
            address: r.address as string || null,
            scope: r.scope as string || null,
            status: r.status as string || "scheduled",
            startDate: d(r.start_date as string),
            dueDate: d(r.due_date as string),
            crew: r.crew as string || null,
            amount: r.amount ? Number(r.amount) : null,
            paymentStatus: r.payment_status as string || "unpaid",
            nextAction: r.next_action as string || null,
            blockers: r.blockers as string || null,
            source: "imported",
          },
        });
        result.created++;
        if (cid) result.linked++;
      } else if (target === "invoices") {
        const cid = r.customer_id as string | undefined;
        await prisma.invoice.create({
          data: {
            id: crypto.randomUUID(),
            externalId: r.external_id as string || null,
            customerId: cid || null,
            invoiceNumber: r.invoice_number as string || null,
            amount: r.amount ? Number(r.amount) : 0,
            amountPaid: r.amount_paid ? Number(r.amount_paid) : 0,
            dueDate: d(r.due_date as string),
            status: r.status as string || "sent",
            notes: r.notes as string || null,
            unlinkedName: r.unlinked_name as string || null,
            source: "imported",
          },
        });
        result.created++;
        if (cid) result.linked++;
        else { result.unlinked++; }
      } else if (target === "leads") {
        await prisma.lead.create({
          data: {
            id: crypto.randomUUID(),
            externalId: r.external_id as string || null,
            name: String(r.name || "Unnamed"),
            source: r.source as string || null,
            phone: r.phone as string || null,
            email: r.email as string || null,
            serviceNeeded: r.service_needed as string || null,
            status: r.status as string || "new",
            estimatedValue: r.estimated_value ? Number(r.estimated_value) : null,
            nextFollowUp: d(r.next_follow_up as string),
            notes: r.notes as string || null,
          },
        });
        result.created++;
      }
    } catch (e) {
      console.error("Import row error:", e);
      result.skippedErr++;
    }
  }

  await prisma.auditLog.create({
    data: { actor: "lenny", action: "imported", payload: JSON.stringify({ target, ...result }) },
  });

  return NextResponse.json(result);
}
