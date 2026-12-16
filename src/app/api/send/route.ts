import { NextResponse } from "next/server";

// Les mutations de suivi restent dans le navigateur, par profil.
// Une simulation ne doit jamais être interprétée comme un envoi SMTP.
export async function POST(req:Request) {
  const {sendEmail}=await req.json();
  if(sendEmail) return NextResponse.json({emailSent:false, error:"L’envoi réel est désactivé dans cette bêta."},{status:409});
  return NextResponse.json({localOnly:true});
}
