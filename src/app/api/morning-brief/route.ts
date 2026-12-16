import { NextResponse } from "next/server";
import { UserProfile } from "@/lib/types";
import { getUserQuotaState } from "@/lib/quotas";
import { buildTop5SniperBrief } from "@/lib/morning-digest";

export const maxDuration = 30;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const userProfile: UserProfile | undefined = body.userProfile;
    const category: "TECH" | "STAGE" = body.category === "STAGE" ? "STAGE" : "TECH";
    const excludedCompanies: string[] = Array.isArray(body.excludedCompanies) ? body.excludedCompanies : [];

    const { record: quota, limits } = getUserQuotaState(userProfile?.email || "guest", userProfile?.email);
    const brief = buildTop5SniperBrief({
      userProfile,
      category,
      city: body.city,
      excludedCompanies
    });

    return NextResponse.json({
      success: true,
      ...brief,
      quota,
      limits
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erreur génération Sélection Sniper" },
      { status: 500 }
    );
  }
}
