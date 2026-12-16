import {NextResponse} from "next/server";
export async function GET(){return NextResponse.json({error:"Planification désactivée en local"},{status:409})}
export const POST=GET;
