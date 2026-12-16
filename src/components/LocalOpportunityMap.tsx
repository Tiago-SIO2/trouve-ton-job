"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type * as LeafletTypes from "leaflet";
import { CityMetadata, CompanyWebsiteIntel, Offer, UserProfile } from "@/lib/types";
import { haversineKm, resolveCityCenter, resolveOfferGeoPoint } from "@/lib/geo-coords";
import { computeCvMatch } from "@/lib/letter";
import {
  MapPin,
  Mail,
  Sparkles,
  Phone,
  Search,
  Crosshair,
  ShieldCheck,
  ArrowRight,
  X,
  Building2
} from "lucide-react";

interface PlottedOffer {
  offer: Offer;
  lat: number;
  lon: number;
  cityLabel: string;
  matchScore: number;
  hasDirectEmail: boolean;
  distanceKm: number | null;
  recentApps30d: number;
}

export default function LocalOpportunityMap({
  offers,
  userProfile,
  filterLocation,
  cityMetaCache,
  theme,
  freshnessMap,
  intelMap,
  onSelectOffer,
  onInvestigateOffer,
  onOpenCallPrep
}: {
  offers: Offer[];
  userProfile: UserProfile;
  filterLocation: string;
  cityMetaCache: Record<string, CityMetadata>;
  theme: "dark" | "light";
  freshnessMap: Record<string, number>;
  intelMap: Record<string, CompanyWebsiteIntel>;
  onSelectOffer: (offer: Offer) => void;
  onInvestigateOffer: (offer: Offer) => void;
  onOpenCallPrep: (offer: Offer) => void;
}) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<LeafletTypes.Map | null>(null);
  const tileLayerRef = useRef<LeafletTypes.TileLayer | null>(null);
  const markersLayerRef = useRef<LeafletTypes.LayerGroup | null>(null);
  const radiusCircleRef = useRef<LeafletTypes.Circle | null>(null);
  const leafletRef = useRef<typeof LeafletTypes | null>(null);

  const [isMapReady, setIsMapReady] = useState(false);
  const [radiusKm, setRadiusKm] = useState<number>(20); // 0 = Toute la France
  const [focusedOfferId, setFocusedOfferId] = useState<string | null>(null);

  // Centre de référence : ville filtrée ou première ville du profil ou Bordeaux par défaut
  const referenceCenter = useMemo(() => {
    if (filterLocation && filterLocation !== "ALL") {
      const resolved = resolveCityCenter(filterLocation, cityMetaCache);
      if (resolved) return resolved;
    }
    const primaryUserCity = (userProfile.locations || "Bordeaux").split(",")[0].trim();
    return resolveCityCenter(primaryUserCity, cityMetaCache) || { lat: 44.8378, lon: -0.5792, cityLabel: "Bordeaux" };
  }, [filterLocation, cityMetaCache, userProfile.locations]);

  // Géolocalise les offres (max 140 pour fluidité maximale)
  const plottedOffers = useMemo<PlottedOffer[]>(() => {
    const out: PlottedOffer[] = [];
    for (const offer of offers.slice(0, 140)) {
      const pt = resolveOfferGeoPoint(offer, cityMetaCache);
      if (!pt) continue;
      const dist = haversineKm(referenceCenter.lat, referenceCenter.lon, pt.lat, pt.lon);
      if (radiusKm > 0 && dist > radiusKm + 4) continue;
      const matchScore = computeCvMatch(offer, userProfile).score;
      const hasDirectEmail = Boolean(offer.selectedEmail && offer.selectedEmail.includes("@"));
      const recentApps30d = freshnessMap[offer.company] ?? offer.recentApps30d ?? 0;
      out.push({
        offer,
        lat: pt.lat,
        lon: pt.lon,
        cityLabel: pt.cityLabel,
        matchScore,
        hasDirectEmail,
        distanceKm: dist,
        recentApps30d
      });
    }
    return out;
  }, [offers, cityMetaCache, referenceCenter, radiusKm, userProfile, freshnessMap]);

  const focusedItem = useMemo(
    () => plottedOffers.find((p) => p.offer.id === focusedOfferId) || plottedOffers[0] || null,
    [plottedOffers, focusedOfferId]
  );

  // Initialisation Leaflet côté client uniquement (SSR-safe)
  useEffect(() => {
    let isMounted = true;

    async function initMap() {
      if (!mapContainerRef.current || mapInstanceRef.current) return;
      const L = (await import("leaflet")).default;
      if (!isMounted || !mapContainerRef.current) return;

      leafletRef.current = L;
      const map = L.map(mapContainerRef.current, {
        center: [referenceCenter.lat, referenceCenter.lon],
        zoom: radiusKm === 0 ? 6 : radiusKm <= 10 ? 12 : 11,
        zoomControl: false,
        attributionControl: false
      });

      L.control.zoom({ position: "bottomright" }).addTo(map);
      markersLayerRef.current = L.layerGroup().addTo(map);
      mapInstanceRef.current = map;
      setIsMapReady(true);
    }

    initMap();

    return () => {
      isMounted = false;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        tileLayerRef.current = null;
        markersLayerRef.current = null;
        radiusCircleRef.current = null;
      }
    };
  }, []);

  // Synchronise les tuiles CARTO Dark / Light selon le thème actif
  useEffect(() => {
    const map = mapInstanceRef.current;
    const L = leafletRef.current;
    if (!isMapReady || !map || !L) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const url =
      theme === "dark"
        ? "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        : "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png";

    tileLayerRef.current = L.tileLayer(url, {
      subdomains: "abcd",
      maxZoom: 19
    }).addTo(map);
  }, [isMapReady, theme]);

  // Synchronise les marqueurs et le cercle de rayon local
  useEffect(() => {
    const map = mapInstanceRef.current;
    const L = leafletRef.current;
    const layer = markersLayerRef.current;
    if (!isMapReady || !map || !L || !layer) return;

    layer.clearLayers();
    if (radiusCircleRef.current) {
      map.removeLayer(radiusCircleRef.current);
      radiusCircleRef.current = null;
    }

    // Cercle de zone de chasse autour du centre actif
    if (radiusKm > 0) {
      radiusCircleRef.current = L.circle([referenceCenter.lat, referenceCenter.lon], {
        radius: radiusKm * 1000,
        color: "#3b82f6",
        weight: 1.5,
        dashArray: "6 6",
        fillColor: "#3b82f6",
        fillOpacity: theme === "dark" ? 0.08 : 0.06
      }).addTo(map);
    }

    // Point central (ville cible / école)
    const centerIcon = L.divIcon({
      className: "ttj-center-pin",
      html: `<div style="width:14px;height:14px;border-radius:9999px;background:#2563eb;border:3px solid #ffffff;box-shadow:0 0 0 6px rgba(37,99,235,0.28);"></div>`,
      iconSize: [14, 14],
      iconAnchor: [7, 7]
    });
    L.marker([referenceCenter.lat, referenceCenter.lon], { icon: centerIcon, interactive: false }).addTo(layer);

    // Marqueurs entreprises
    plottedOffers.forEach((item) => {
      const isSelected = focusedItem?.offer.id === item.offer.id;
      const bg = item.hasDirectEmail
        ? item.matchScore >= 90
          ? "#10b981"
          : "#22c55e"
        : item.matchScore >= 90
        ? "#8b5cf6"
        : "#3b82f6";
      const size = isSelected ? 34 : 26;
      const border = isSelected ? "3px solid #ffffff" : "2px solid rgba(255,255,255,0.9)";
      const shadow = isSelected
        ? "0 0 0 6px rgba(59,130,246,0.35), 0 8px 20px rgba(0,0,0,0.45)"
        : "0 4px 12px rgba(0,0,0,0.35)";

      const icon = L.divIcon({
        className: "ttj-company-pin",
        html: `<div style="
          width:${size}px;height:${size}px;border-radius:9999px;
          background:${bg};border:${border};box-shadow:${shadow};
          display:flex;align-items:center;justify-content:center;
          color:#ffffff;font-weight:700;font-size:${isSelected ? 11 : 9}px;
          font-family:Inter,system-ui,sans-serif;cursor:pointer;
          transition:transform 0.15s ease;
        ">${item.matchScore}</div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2]
      });

      const marker = L.marker([item.lat, item.lon], { icon, zIndexOffset: isSelected ? 600 : 100 });
      marker.bindTooltip(
        `<div style="font-family:Inter,system-ui,sans-serif;font-size:11px;font-weight:600;">${item.offer.company}<br/><span style="font-weight:400;opacity:0.85;">${item.matchScore}% match · ${item.hasDirectEmail ? "E-mail direct" : "Offre publiée"}</span></div>`,
        { direction: "top", offset: [0, -12] }
      );
      marker.on("click", () => {
        setFocusedOfferId(item.offer.id);
      });
      marker.addTo(layer);
    });
  }, [isMapReady, plottedOffers, focusedItem?.offer.id, referenceCenter, radiusKm, theme]);

  // Recentre quand le centre ou le rayon change
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!isMapReady || !map) return;
    const zoom = radiusKm === 0 ? 6 : radiusKm <= 10 ? 12 : radiusKm <= 25 ? 11 : 10;
    map.setView([referenceCenter.lat, referenceCenter.lon], zoom, { animate: true });
  }, [isMapReady, referenceCenter.lat, referenceCenter.lon, radiusKm]);

  function handleRecenter() {
    const map = mapInstanceRef.current;
    if (!map) return;
    const zoom = radiusKm === 0 ? 6 : radiusKm <= 10 ? 12 : 11;
    map.setView([referenceCenter.lat, referenceCenter.lon], zoom, { animate: true });
  }

  return (
    <div className="space-y-3">
      {/* Barre de contrôle carte locale */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800/90">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-blue-600/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              Radar Géographique · {referenceCenter.cityLabel}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">{plottedOffers.length}</span>{" "}
              entreprises géolocalisées {radiusKm > 0 ? `dans un rayon de ${radiusKm} km` : "sur toute la France"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { km: 10, label: "10 km" },
            { km: 20, label: "20 km" },
            { km: 40, label: "40 km" },
            { km: 0, label: "France" }
          ].map((opt) => (
            <button
              key={opt.km}
              type="button"
              onClick={() => setRadiusKm(opt.km)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                radiusKm === opt.km
                  ? "bg-blue-600 text-white shadow-sm"
                  : "bg-slate-100 dark:bg-[#070B14] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-blue-500/40"
              }`}
            >
              {opt.label}
            </button>
          ))}
          <button
            type="button"
            onClick={handleRecenter}
            className="p-1.5 rounded-lg bg-slate-100 dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-blue-500 cursor-pointer"
            title="Recentrer sur la ville"
          >
            <Crosshair className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Conteneur Carte Interactive + Fiche Entreprise sélectionnée */}
      <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-lg bg-slate-900">
        <div ref={mapContainerRef} className="w-full h-[460px] sm:h-[540px] z-0" />

        {/* Légende flottante haut-gauche */}
        <div className="pointer-events-none absolute top-3 left-3 z-[400] flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold bg-white/95 dark:bg-[#0B1120]/90 text-slate-800 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700/80 shadow-sm backdrop-blur-md">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>E-mail Direct Vérifié</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold bg-white/95 dark:bg-[#0B1120]/90 text-slate-800 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700/80 shadow-sm backdrop-blur-md">
            <span className="w-2 h-2 rounded-full bg-blue-500" />
            <span>Offre Publiée</span>
          </span>
          <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-medium bg-white/95 dark:bg-[#0B1120]/90 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/80 shadow-sm backdrop-blur-md">
            <span>Chiffre sur le point = Score Match CV %</span>
          </span>
        </div>

        {/* Fiche flottante de l'entreprise cliquée */}
        {focusedItem && (
          <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:w-[410px] z-[400] p-4 rounded-2xl bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-md border border-slate-200 dark:border-slate-700/90 shadow-2xl space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {focusedItem.offer.company}
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                    {focusedItem.matchScore}% match
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 truncate">{focusedItem.offer.title}</p>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="w-3 h-3" />
                    <span>{focusedItem.cityLabel}</span>
                    {focusedItem.distanceKm !== null && (
                      <span className="text-blue-600 dark:text-blue-400 font-medium">
                        · ~{focusedItem.distanceKm < 1 ? "< 1" : focusedItem.distanceKm.toFixed(1)} km
                      </span>
                    )}
                  </span>
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                    <ShieldCheck className="w-3 h-3" />
                    <span>
                      {focusedItem.recentApps30d === 0
                        ? "PME vierge (0/4)"
                        : `${focusedItem.recentApps30d}/4 ce mois`}
                    </span>
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setFocusedOfferId(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {intelMap[focusedItem.offer.id] && (
              <div className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200/70 dark:border-blue-500/20 text-[11px] text-slate-700 dark:text-slate-300 line-clamp-2">
                <span className="font-semibold text-blue-700 dark:text-blue-300">Enquête site : </span>
                {intelMap[focusedItem.offer.id].realActivity}
              </div>
            )}

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => onSelectOffer(focusedItem.offer)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Ouvrir &amp; Postuler</span>
                <ArrowRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectOffer(focusedItem.offer);
                  onInvestigateOffer(focusedItem.offer);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-100 dark:hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-500/30 text-[11px] font-semibold cursor-pointer"
                title="Enquêter en direct sur le site web de cette PME"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Enquêter</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenCallPrep(focusedItem.offer)}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30 text-[11px] font-semibold cursor-pointer"
                title="Mode Appel Express (2 min)"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Appel</span>
              </button>
            </div>
          </div>
        )}

        {plottedOffers.length === 0 && (
          <div className="absolute inset-0 z-[350] flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-4">
            <div className="max-w-sm p-5 rounded-2xl bg-white dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 text-center space-y-2.5 shadow-xl">
              <Sparkles className="w-5 h-5 text-blue-500 mx-auto" />
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Aucune entreprise dans ce rayon de {radiusKm} km autour de {referenceCenter.cityLabel}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Élargis le rayon à 40 km / France ou lance un scan sur cette ville.
              </p>
              <button
                type="button"
                onClick={() => setRadiusKm(0)}
                className="px-3.5 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold cursor-pointer"
              >
                Afficher toute la France
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
