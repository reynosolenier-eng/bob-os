// BOB — seed Lenny's real business data into Postgres.
// Ported directly from reference/bob_command_center.jsx realData().
// Idempotent: uses migrate-backup.mjs logic (upsert by id).
// Run: node scripts/seed-real-data.mjs

import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

const t = new Date().toISOString().slice(0, 10);
const D = (s) => (s ? new Date(s + "T12:00:00Z") : null);
const now = () => new Date();

const customers = [
  { id: "cust-bob-parker",    name: "Bob Parker",                          phone: null,           email: "Sculptorgp@aol.com",                 address: "3300 North Federal Highway, Light House Point, FL 33064",  tags: "Collections",                                            notes: "Email collection follow-up for invoice 123 and verify phone before calling. Largest lifetime account (~$56.9K) — no phone on file." },
  { id: "cust-bruce-baker",   name: "Bruce Baker",                         phone: "5616099971",   email: null,                                 address: "5720 Northwest 63rd Way, Parkland, FL 33067",              tags: "Collections; Scheduling; Cash Risk",                      notes: "Call or text to confirm payment status, schedule, and next production milestone." },
  { id: "cust-valentine",     name: "Valentine Residence",                 phone: "6015742086",   email: null,                                 address: null,                                                      tags: "Collections",                                            notes: "Call for payment follow-up on invoice 127." },
  { id: "cust-lodginus",      name: "Lodginus LLC",                        phone: "9547089587",   email: "Hello@lodginus.com",                 address: null,                                                      tags: "Collections",                                            notes: "Use email plus phone for invoice 42 collection follow-up." },
  { id: "cust-village",       name: "Village townhouse of Pompano Beach",  phone: "9542639666",   email: "Waltfab@gmail.com",                  address: null,                                                      tags: "Collections",                                            notes: "Follow up on invoice 28 and confirm whether Walter Fabiszewski is the active contact." },
  { id: "cust-kyle",          name: "Kyle",                                phone: "3053007953",   email: null,                                 address: "1910 Preston Trail, Coral Springs, FL 33071",             tags: "Scheduling; Cash Risk",                                  notes: "Call or text before scheduling; 100% of job amount is still due." },
  { id: "cust-evan",          name: "Evan Contractor",                     phone: "9542588865",   email: "Evanhelfman@yahoo.com",              address: null,                                                      tags: "Scheduling; Cash Risk",                                  notes: "Confirm deposit/payment checkpoint before crew scheduling." },
  { id: "cust-avc",           name: "AVC Consultants",                     phone: null,           email: "Vinny42684@gmail.com",               address: "5359 North Nob Hill Road, Sunrise, FL 33351",             tags: "Collections; Scheduling; Estimate Follow-Up; Cash Risk", notes: "Connect collection, Club Work scheduling, and estimate 95 follow-up under one contact thread. Secondary email: tonianned15@yahoo.com." },
  { id: "cust-pots",          name: "Pots Residence",                      phone: "9542137922",   email: "pottsjamy954@gmail.com",             address: "5472 Northwest 1st Avenue, Fort Lauderdale, FL 33309",    tags: "Estimate Follow-Up",                                     notes: "Follow up on estimate 62, the largest open estimate opportunity." },
  { id: "cust-genesis",       name: "Genesis alliance group",              phone: "5617039250",   email: "accounting@genesisalliancegroup.com", address: "1777 Blount Road, 510, Pompano Beach, FL 33069",         tags: "Estimate Follow-Up",                                     notes: "Confirm whether estimate 75 is still active and who approves it." },
  { id: "cust-iris",          name: "Iris Construction",                   phone: null,           email: "Ecarmona@iris-construction.com",     address: "3550 Salt Creek Lane, suite 104, Arlington Heights, IL 60005", tags: "Estimate Follow-Up",                                 notes: "Email follow-up on estimate 107 and request a decision timeline." },
  { id: "cust-firstint",      name: "First Integrity, Property Solutions", phone: "9549951028",   email: "Slbtcpm@gmail.com",                  address: null,                                                      tags: "Estimate Follow-Up",                                     notes: "Call or email to learn what is blocking estimate 92 approval." },
  { id: "cust-paulc",         name: "Paul C",                              phone: null,           email: null,                                 address: null,                                                      tags: "Scheduling",                                             notes: "Texture spray job 135 — confirm schedule date and payment terms." },
];

const jobs = [
  { id: "job-137", externalId: "137", customerId: "cust-bruce-baker", title: "Drywall install — level 5 finish, frame out windows, new framing", address: "5720 Northwest 63rd Way, Parkland, FL 33067", amount: 31359,  paymentStatus: "partial",  status: "active",    nextAction: "Confirm balance after $7,500 check and set next payment milestone", blockers: "",                                            scope: "Drywall install, level 5 finish, framing out windows, new framing." },
  { id: "job-136", externalId: "136", customerId: "cust-kyle",        title: "Hidden door bookshelf",                                          address: "1910 Preston Trail, Coral Springs, FL 33071",             amount: 9000,   paymentStatus: "unpaid",   status: "scheduled", nextAction: "Collect deposit before scheduling",                                blockers: "100% of job amount still due — deposit rule applies", scope: "" },
  { id: "job-133", externalId: "133", customerId: "cust-evan",        title: "New electrical work — Waters Edge",                              address: "",                                                        amount: 9050,   paymentStatus: "unpaid",   status: "scheduled", nextAction: "Confirm deposit/payment checkpoint before crew scheduling",         blockers: "100% of job amount still due",                         scope: "" },
  { id: "job-135", externalId: "135", customerId: "cust-paulc",       title: "Texture spray",                                                  address: "",                                                        amount: 1200,   paymentStatus: "unpaid",   status: "scheduled", nextAction: "Confirm schedule date and payment terms",                          blockers: "",                                                    scope: "" },
  { id: "job-132", externalId: "132", customerId: "cust-avc",         title: "Club Work",                                                      address: "5359 North Nob Hill Road, Sunrise, FL 33351",             amount: 1600,   paymentStatus: "unpaid",   status: "scheduled", nextAction: "Tie scheduling to collections and estimate 95 — one thread",       blockers: "100% of job amount still due",                         scope: "" },
];

const invoices = [
  { id: "inv-123", externalId: "123", invoiceNumber: "123", customerId: "cust-bob-parker", amount: 24230.14, amountPaid: 0,    dueDate: null, status: "sent", notes: "Job 103. Verify invoice status, then send direct payment follow-up." },
  { id: "inv-159", externalId: "159", invoiceNumber: "159", customerId: "cust-bruce-baker", amount: 31359,   amountPaid: 7500, dueDate: null, status: "sent", notes: "Job 137. $7,500 check received; $23,859 balance. Request next payment date." },
  { id: "inv-127", externalId: "127", invoiceNumber: "127", customerId: "cust-valentine",  amount: 15200,   amountPaid: 0,    dueDate: null, status: "sent", notes: "Job 106. Review project status; send payment reminder if work is complete." },
  { id: "inv-42",  externalId: "42",  invoiceNumber: "42",  customerId: "cust-lodginus",   amount: 13360.32, amountPaid: 0,   dueDate: null, status: "sent", notes: "Job 40. Check aging and contact customer with payment options." },
  { id: "inv-28",  externalId: "28",  invoiceNumber: "28",  customerId: "cust-village",    amount: 10798.36, amountPaid: 0,   dueDate: null, status: "sent", notes: "Job 29. Confirm active contact, then send collection follow-up." },
];

const leads = [
  { id: "lead-62",   externalId: "62",  name: "Pots Residence",                            serviceNeeded: "Estimate 62 — open proposal",                  estimatedValue: 203170.58, source: "Estimate pipeline",       status: "estimate sent", nextFollowUp: D(t), notes: "Largest open estimate. Push for a decision." },
  { id: "lead-75",   externalId: "75",  name: "Genesis alliance group",                    serviceNeeded: "Estimate 75 — open proposal",                  estimatedValue: 99970.36,  source: "Estimate pipeline",       status: "estimate sent", nextFollowUp: D(t), notes: "Confirm still active and who approves it." },
  { id: "lead-107",  externalId: "107", name: "Iris Construction",                         serviceNeeded: "Estimate 107 — open proposal",                 estimatedValue: 86950,     source: "Estimate pipeline",       status: "estimate sent", nextFollowUp: D(t), notes: "Request a decision timeline." },
  { id: "lead-92",   externalId: "92",  name: "First Integrity, Property Solutions",       serviceNeeded: "Estimate 92 — open proposal",                  estimatedValue: 37000,     source: "Estimate pipeline",       status: "estimate sent", nextFollowUp: D(t), notes: "Find out what is blocking approval." },
  { id: "lead-95",   externalId: "95",  name: "AVC Consultants",                           serviceNeeded: "Estimate 95 — open proposal",                  estimatedValue: 21250,     source: "Estimate pipeline",       status: "estimate sent", nextFollowUp: D(t), notes: "Same contact as collections + job 132 — one thread." },
  { id: "lead-cr",   externalId: null,  name: "Cristina Varas",                            serviceNeeded: "Inquiry from Wix site chat",                   estimatedValue: null,      source: "Wix site chat",           status: "new",           nextFollowUp: D(t), notes: "Needs response — open Wix Inbox, read exact request, reply quickly." },
  { id: "lead-sola", externalId: null,  name: "Sola Salon Studios (via Banyan Construction)", serviceNeeded: "Bid invite — 501 NW 7th Avenue, Fort Lauderdale", estimatedValue: null, source: "Bid invitation — Ben Bezy", status: "contacted",   nextFollowUp: D(t), notes: "Bid was due 2026-06-05 — decide today whether to pursue and follow up immediately if yes." },
];

const followups = [
  { id: "fup-bob",       customerId: "cust-bob-parker",  dueDate: D(t), priority: "high", message: "Collections: verify invoice 123 status, then send direct payment follow-up ($24,230.14)",      status: "pending" },
  { id: "fup-bruce",     customerId: "cust-bruce-baker", dueDate: D(t), priority: "high", message: "Collections: confirm $23,859 balance after $7,500 check and request next payment date",         status: "pending" },
  { id: "fup-valentine", customerId: "cust-valentine",   dueDate: D(t), priority: "high", message: "Collections: review project status; send payment reminder on invoice 127 if work is complete", status: "pending" },
  { id: "fup-lodginus",  customerId: "cust-lodginus",    dueDate: D(t), priority: "high", message: "Collections: check aging on invoice 42 and contact with payment options",                      status: "pending" },
  { id: "fup-village",   customerId: "cust-village",     dueDate: D(t), priority: "high", message: "Collections: confirm active contact, then send follow-up on invoice 28",                       status: "pending" },
  { id: "fup-security",  customerId: null,               dueDate: D(t), priority: "high", message: "Security: verify the Gmail forwarding request (rentatradefl@gmail.com → lennysdrywallservices@gmail.com) was set up by Lenny before approving", status: "pending" },
];

const memories = [
  { id: "mem-deposit",   category: "business",  title: "Deposit rule",                      content: "No job gets scheduled on the calendar until the deposit clears.",                                                                                              importance: "high" },
  { id: "mem-avc",       category: "customer",  title: "AVC Consultants — one thread",      content: "AVC has open collections, job 132 scheduling, and estimate 95 all on one contact (Vinny42684@gmail.com). Handle as a single conversation, not three.",       importance: "high" },
  { id: "mem-bob",       category: "customer",  title: "Bob Parker contact gap",            content: "Largest lifetime account (~$56.9K) but no phone number on file — verify a number before calling; email is Sculptorgp@aol.com.",                              importance: "high" },
  { id: "mem-rat",       category: "business",  title: "Rent A Trade brand system",         content: "Palette: navy #13355f, dark navy #0e2a4d, bone #fffaf0, amber #ffb933. Founder-led personal voice — built by a tradesman for tradespeople. Never corporate blasts.", importance: "medium" },
  { id: "mem-sola",      category: "decision",  title: "Sola Salon bid status",             content: "Bid via Ben Bezy / Banyan Construction for Sola Salon Studios, 501 NW 7th Ave Fort Lauderdale, was due 2026-06-05. Decision needed: pursue late or release.", importance: "high" },
];

const specialists = [
  { id: "spec-nick", name: "Nick Stults", trade: null, phone: null, profileStatus: "incomplete", onboarding: "applied", nextAction: "Follower — activate as Rent A Trade specialist; get trade, license, photos", notes: "From Rent A Trade outreach activity." },
];

async function main() {
  console.log("Seeding BOB real data into Neon…");

  for (const c of customers) {
    await prisma.customer.upsert({
      where: { id: c.id },
      create: { ...c, source: "imported", createdAt: now() },
      update: { name: c.name, phone: c.phone, email: c.email, address: c.address, tags: c.tags, notes: c.notes },
    });
  }
  console.log(`  customers: ${customers.length}`);

  for (const j of jobs) {
    await prisma.job.upsert({
      where: { id: j.id },
      create: { ...j, source: "imported", createdAt: now() },
      update: { title: j.title, amount: j.amount, status: j.status, paymentStatus: j.paymentStatus, nextAction: j.nextAction, blockers: j.blockers },
    });
  }
  console.log(`  jobs: ${jobs.length}`);

  for (const i of invoices) {
    await prisma.invoice.upsert({
      where: { id: i.id },
      create: { ...i, source: "imported", createdAt: now() },
      update: { amount: i.amount, amountPaid: i.amountPaid, status: i.status, notes: i.notes },
    });
  }
  console.log(`  invoices: ${invoices.length}`);

  for (const l of leads) {
    await prisma.lead.upsert({
      where: { id: l.id },
      create: { ...l, recordSource: "imported", createdAt: now() },
      update: { name: l.name, status: l.status, estimatedValue: l.estimatedValue },
    });
  }
  console.log(`  leads: ${leads.length}`);

  for (const f of followups) {
    await prisma.followUp.upsert({
      where: { id: f.id },
      create: { ...f, source: "imported", createdAt: now() },
      update: { message: f.message, status: f.status },
    });
  }
  console.log(`  followups: ${followups.length}`);

  for (const m of memories) {
    await prisma.memoryItem.upsert({
      where: { id: m.id },
      create: { ...m, source: "imported", createdAt: now() },
      update: { content: m.content },
    });
  }
  console.log(`  memories: ${memories.length}`);

  for (const s of specialists) {
    await prisma.specialist.upsert({
      where: { id: s.id },
      create: { ...s, source: "imported", createdAt: now() },
      update: { name: s.name, nextAction: s.nextAction },
    });
  }
  console.log(`  specialists: ${specialists.length}`);

  // Timeline backfill
  const events = [
    ...customers.map(c => ({ entityType: "customer", entityId: c.id, customerId: c.id, label: "Customer added", occurredAt: now() })),
    ...jobs.map(j => ({ entityType: "job", entityId: j.id, customerId: j.customerId, label: `Job created — ${j.title}`, occurredAt: now() })),
    ...invoices.map(i => ({ entityType: "invoice", entityId: i.id, customerId: i.customerId, label: `Invoice #${i.invoiceNumber} created — $${i.amount}`, occurredAt: now() })),
    ...followups.filter(f => f.customerId).map(f => ({ entityType: "followup", entityId: f.id, customerId: f.customerId, label: `Follow-up created — ${f.message.slice(0, 60)}`, occurredAt: now() })),
  ];
  await prisma.event.createMany({ data: events, skipDuplicates: true });
  console.log(`  events backfilled: ${events.length}`);

  await prisma.auditLog.create({
    data: { actor: "system", action: "imported", payload: JSON.stringify({ source: "seed-real-data", customers: customers.length, jobs: jobs.length, invoices: invoices.length, leads: leads.length }) },
  });

  const totalAR = invoices.reduce((s, i) => s + (i.amount - i.amountPaid), 0);
  console.log(`\nSeed complete. Total open AR: $${totalAR.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  console.log("Expected: $87,447.82 — acceptance test should pass.\n");
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
