// Serialized forms of Prisma models (dates as ISO strings).
// These are the types used on the frontend and in API responses.

export interface BobCustomer {
  id: string;
  externalId?: string | null;
  name: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  tags?: string | null;
  notes?: string | null;
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface BobJob {
  id: string;
  externalId?: string | null;
  customerId?: string | null;
  title: string;
  address?: string | null;
  scope?: string | null;
  status: string;
  startDate?: string | null;
  dueDate?: string | null;
  crew?: string | null;
  amount?: number | null;
  paymentStatus: string;
  nextAction?: string | null;
  blockers?: string | null;
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface BobInvoice {
  id: string;
  externalId?: string | null;
  customerId?: string | null;
  jobId?: string | null;
  invoiceNumber?: string | null;
  amount: number;
  amountPaid: number;
  dueDate?: string | null;
  status: string;
  notes?: string | null;
  unlinkedName?: string | null;
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface BobLead {
  id: string;
  externalId?: string | null;
  name: string;
  source?: string | null;
  phone?: string | null;
  email?: string | null;
  serviceNeeded?: string | null;
  status: string;
  estimatedValue?: number | null;
  nextFollowUp?: string | null;
  notes?: string | null;
  recordSource: string;
  createdAt: string;
  updatedAt: string;
}

export interface BobFollowUp {
  id: string;
  customerId?: string | null;
  dueDate?: string | null;
  priority: string;
  message: string;
  status: string;
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface BobMemory {
  id: string;
  category: string;
  title: string;
  content: string;
  importance: string;
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface BobApproval {
  id: string;
  type: string;
  recipient: string;
  subject?: string | null;
  body: string;
  relatedType?: string | null;
  relatedId?: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface BobSpecialist {
  id: string;
  name: string;
  trade?: string | null;
  phone?: string | null;
  profileStatus: string;
  onboarding: string;
  nextAction?: string | null;
  notes?: string | null;
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface BobMessage {
  id: string;
  source: string; // "sms" | "email"
  direction: string; // "inbound" | "outbound"
  from: string;
  to?: string | null;
  body: string;
  subject?: string | null;
  category?: string | null;
  summary?: string | null;
  customerId?: string | null;
  externalId?: string | null;
  threadId?: string | null;
  isRead: boolean;
  receivedAt: string;
  createdAt: string;
}

export interface BobData {
  customers: BobCustomer[];
  jobs: BobJob[];
  invoices: BobInvoice[];
  leads: BobLead[];
  followups: BobFollowUp[];
  memories: BobMemory[];
  approvals: BobApproval[];
  specialists: BobSpecialist[];
  messages: BobMessage[];
}

export interface InboxSignal {
  messageId: string;
  threadId: string;
  from: string;
  subject: string;
  snippet: string;
  date: string;
  category: "lead" | "cash_signal" | "customer_thread" | "ignore";
  summary: string;
  suggestedAction: string | null;
  matchedCustomer: string | null;
  matchedCustomerId: string | null;
  draftSubject: string | null;
  draftBody: string | null;
}

export interface CalendarEvent {
  id: string;
  summary: string;
  description: string | null;
  location: string | null;
  start: string;
  end: string;
  allDay: boolean;
}

export interface CommandResult {
  text?: string;
  items?: Array<{ title: string; sub?: string; right?: string }>;
  goto?: string;
  draft?: {
    type: string;
    recipient: string;
    subject?: string;
    body: string;
  };
  effect?: {
    addApproval?: BobApproval;
    addMemory?: BobMemory;
    openForm?: string;
    openDossier?: string;
  };
  fallback?: boolean;
}
