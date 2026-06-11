import { NextResponse } from "next/server";
import { requireAuth, loadAllData } from "@/lib/api-helpers";

export async function GET() {
  const err = await requireAuth();
  if (err) return err;
  const data = await loadAllData();
  return NextResponse.json(data);
}
