import type { BobData, BobCustomer, BobInvoice, BobLead, BobApproval } from "./types";
import { bal, invStatus, firstName, digits, relatedMemories, todayStr } from "./engine";

export function composeFollowUp(d: BobData, customer: BobCustomer): BobApproval {
  const od = d.invoices.filter((i) => i.customerId === customer.id && invStatus(i) === "overdue");
  const job = d.jobs.find((j) => j.customerId === customer.id && j.status !== "done");
  const prefersText = relatedMemories(d, customer.name).some((m) =>
    /prefers? text|text message|texting/i.test(m.title + " " + m.content)
  );
  let subject: string, body: string;
  if (od.length) {
    const total = od.reduce((s, i) => s + bal(i), 0);
    const nums = od.map((i) => "#" + (i.invoiceNumber || "—")).join(", ");
    subject = `Open balance — $${Math.round(total).toLocaleString()}`;
    body = `Hi ${firstName(customer.name)}, it's Lenny from Lenny's Drywall Service. Friendly reminder — invoice ${nums} has an open balance of $${Math.round(total).toLocaleString()} that was due ${od[0].dueDate || "recently"}. Want to make sure it didn't slip through the cracks. Reply here or give me a call and we'll square it away. Thanks!`;
  } else {
    subject = job ? `Checking in — ${job.title}` : "Checking in";
    body = `Hi ${firstName(customer.name)}, it's Lenny from Lenny's Drywall Service. Wanted to check in on ${job ? `the ${job.title.toLowerCase()}` : "your project"} and see if you have any questions or need anything from my end. Happy to help whenever you're ready.`;
  }
  return {
    id: crypto.randomUUID(),
    type: od.length || prefersText ? "text" : "follow-up",
    recipient: customer.name + (customer.phone ? ` (${customer.phone})` : ""),
    subject,
    body,
    relatedType: "customer",
    relatedId: customer.id,
    status: "pending",
    createdAt: todayStr(),
    updatedAt: todayStr(),
  };
}

export function composeCollection(d: BobData, inv: BobInvoice): BobApproval {
  const c = d.customers.find((x) => x.id === inv.customerId) || {
    id: "", name: inv.unlinkedName || "Customer", phone: null, email: null,
  };
  const b = bal(inv);
  return {
    id: crypto.randomUUID(),
    type: c.email && !c.phone ? "email" : "text",
    recipient: c.name + (c.phone ? ` (${c.phone})` : ""),
    subject: `Invoice #${inv.invoiceNumber || "—"} — $${Math.round(b).toLocaleString()} open`,
    body: `Hi ${firstName(c.name)}, it's Lenny from Lenny's Drywall Service. Following up on invoice #${inv.invoiceNumber || "—"} — there's an open balance of $${Math.round(b).toLocaleString()} on my end. Want to get this squared away for both of us. Let me know the best way to handle payment, or call/text me and we'll sort it out today. Thanks!`,
    relatedType: "customer",
    relatedId: c.id || null,
    status: "pending",
    createdAt: todayStr(),
    updatedAt: todayStr(),
  };
}

export function composeEstimateChase(d: BobData, lead: BobLead): BobApproval {
  const est = lead.externalId ? `estimate ${lead.externalId}` : "the estimate I sent over";
  return {
    id: crypto.randomUUID(),
    type: lead.phone ? "text" : "email",
    recipient: lead.name + (lead.phone ? ` (${lead.phone})` : ""),
    subject: `Checking in on ${lead.externalId ? "estimate " + lead.externalId : "your estimate"}`,
    body: `Hi ${firstName(lead.name)}, it's Lenny from Lenny's Drywall Service. Wanted to check in on ${est}${Number(lead.estimatedValue) ? ` ($${Math.round(Number(lead.estimatedValue)).toLocaleString()})` : ""} — any questions I can answer, or anything you'd like adjusted? If it looks good, give me a start window that works for you and I'll lock the schedule in. Appreciate you!`,
    relatedType: "lead",
    relatedId: lead.id,
    status: "pending",
    createdAt: todayStr(),
    updatedAt: todayStr(),
  };
}
