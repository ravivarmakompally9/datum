"use client";

import "leaflet/dist/leaflet.css";
import { CircleMarker, MapContainer, TileLayer, Tooltip } from "react-leaflet";
import { useRouter } from "next/navigation";
import type { Building } from "@/lib/api";
import { RISK_COLOR, RISK_LABEL } from "@/lib/format";

export default function BuildingsMap({ buildings }: { buildings: Building[] }) {
  const router = useRouter();
  const placed = buildings.filter((b) => b.lat != null && b.lng != null);
  const center: [number, number] = placed.length
    ? [placed.reduce((s, b) => s + b.lat!, 0) / placed.length, placed.reduce((s, b) => s + b.lng!, 0) / placed.length]
    : [19.076, 72.8777];

  return (
    <MapContainer center={center} zoom={11} scrollWheelZoom={false} className="h-full w-full" attributionControl>
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        className="map-tiles"
      />
      {placed.map((b) => {
        const color = b.risk_level ? RISK_COLOR[b.risk_level] : "var(--steel)";
        return (
          <CircleMarker
            key={b.id}
            center={[b.lat!, b.lng!]}
            radius={b.risk_level === "critical" ? 11 : 8}
            pathOptions={{ color: "#fff", weight: 2, fillColor: color, fillOpacity: 1 }}
            eventHandlers={{ click: () => router.push(`/buildings/${b.id}`) }}
          >
            <Tooltip direction="top" offset={[0, -8]}>
              <strong>{b.name}</strong>
              <br />
              {b.risk_level ? `${RISK_LABEL[b.risk_level]} risk` : "Not rated"}
            </Tooltip>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
