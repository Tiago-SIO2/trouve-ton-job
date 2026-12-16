import { NextResponse } from "next/server";
import { getOffers, updateOffer } from "@/lib/db";
import { buildAuthenticCoverLetter } from "@/lib/letter";

export async function POST(req: Request) {
  const { offerId, action } = await req.json();
  const offers = getOffers();
  const offer = offers.find((o) => o.id === offerId);

  if (!offer) {
    return NextResponse.json({ error: "Offre introuvable" }, { status: 404 });
  }

  if (action === "adapt_cv") {
    const cvHook = `${offer.title} | Rythme 2 sem. entreprise / 1 sem. école (Sept. 2026 - Août 2027) | PHP • Symfony • Python • JS • SQL`;
    const updated = updateOffer(offer.id, { cvHook });
    return NextResponse.json({ offer: updated });
  }

  const generatedLetter = buildAuthenticCoverLetter(
    offer.company,
    offer.title,
    offer.location,
    offer.tags,
    offer.directorName
  );

  const updated = updateOffer(offer.id, {
    generatedLetter,
    status: offer.status === "Postulé" ? "Postulé" : "Prêt 1-Clic"
  });

  return NextResponse.json({ offer: updated });
}
