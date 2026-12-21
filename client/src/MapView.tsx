import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface Pin { id: number | string; lat: number; lng: number; label: string; emoji?: string; href?: string }

export function MapView({ center, pins = [], radiusKm, me, tall, onPin }: {
  center: [number, number]; pins?: Pin[]; radiusKm?: number; me?: [number, number]; tall?: boolean; onPin?: (p: Pin) => void;
}) {
  const el = useRef<HTMLDivElement>(null), map = useRef<L.Map | null>(null), layer = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!el.current || map.current) return;
    map.current = L.map(el.current, { scrollWheelZoom: false, attributionControl: true }).setView(center, 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => { map.current?.stop(); map.current?.remove(); map.current = null; layer.current = null; };
  }, []);

  useEffect(() => {
    const m = map.current, g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    const pts: L.LatLngExpression[] = [];
    if (me) {
      L.circleMarker(me, { radius: 8, color: '#fff', weight: 3, fillColor: '#1d4ed8', fillOpacity: 1 }).bindTooltip('You').addTo(g);
      pts.push(me);
    }
    for (const p of pins) {
      const marker = L.marker([p.lat, p.lng], {
        icon: L.divIcon({ className: '', html: `<div class="pin"><span>${p.emoji || '📍'}</span></div>`, iconSize: [30, 30], iconAnchor: [15, 30] }),
        title: p.label,
      }).addTo(g);
      marker.bindTooltip(p.label);
      if (onPin) marker.on('click', () => onPin(p));
      pts.push([p.lat, p.lng]);
    }
    if (radiusKm) L.circle(center, { radius: radiusKm * 1000, color: '#3159d9', weight: 1, fillOpacity: 0.06 }).addTo(g);
    if (pts.length > 1) m.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 14, animate: false });
    else m.setView(pts[0] || center, radiusKm ? 11 : 13, { animate: false });
  }, [pins, me, center, radiusKm, onPin]);

  return <div ref={el} className={'map' + (tall ? ' tall' : '')} role="img" aria-label="Map" />;
}
