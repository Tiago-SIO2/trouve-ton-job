import { NextResponse } from "next/server";
import {
  getCompanyRecentApplicationsCount,
  getPoolHealthStats,
  MAX_APPS_PER_COMPANY_30D
} from "@/lib/market-pool";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const companies: string[] = Array.isArray(body.companies) ? body.companies.slice(0, 250) : [];
    const counts: Record<string, number> = {};
    for (const c of companies) {
      if (typeof c === "string" && c.trim()) {
        counts[c] = getCompanyRecentApplicationsCount(c);
      }
    }
    return NextResponse.json({
      success: true,
      counts,
      maxAppsPerCompany30d: MAX_APPS_PER_COMPANY_30D,
      poolStats: getPoolHealthStats()
    });
  } catch {
    return NextResponse.json({ success: false, counts: {}, maxAppsPerCompany30d: MAX_APPS_PER_COMPANY_30D });
  }
}
