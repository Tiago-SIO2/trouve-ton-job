import { NextResponse } from "next/server";
import { UserProfile } from "@/lib/types";
import {
  buildMorningDigestEmailContent,
  buildTop5SniperBrief,
  deliverMorningDigestEmail,
  getMorningSubscription,
  markMorningSubscriptionSent,
  upsertMorningSubscription
} from "@/lib/morning-digest";

export const maxDuration = 30;

export async function GET(){
  return NextResponse.json({configured:false,enabled:false,localOnly:true});
}
export async function POST(){
  return NextResponse.json({error:"Le briefing reste disponible dans la V3. Aucun e-mail automatique en mode local."},{status:409});
}
