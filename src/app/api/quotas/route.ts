import { NextResponse } from "next/server";
import { getUserQuotaState } from "@/lib/quotas";
import { getPoolHealthStats } from "@/lib/market-pool";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const userKey = searchParams.get("userKey") || searchParams.get("email") || "guest";
  const email = searchParams.get("email") || undefined;

  const { record, limits, isFounder } = getUserQuotaState(userKey, email);
  const poolStats = getPoolHealthStats();

  return NextResponse.json({
    success: true,
    quota: record,
    limits,
    isFounder,
    poolStats
  });
}
