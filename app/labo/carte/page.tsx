"use client";
/** Map lab: the villa map with demo players (or the real ones when the state loads). */
import { useEffect, useState } from "react";
import { VillaMap, type MapPlayer } from "../../map/VillaMap";
import { useTheme } from "../../theme";
import { REGION_BONUS } from "@/lib/collection";
import { mapSpotsView } from "@/lib/spots";
import { championsOf, REGION_NAMES, ROAD, type RegionId } from "@/lib/regions";

const REGIONS = Object.fromEntries((Object.keys(REGION_NAMES) as RegionId[]).map((id) => {
  const i = ROAD.findIndex((r) => r.region === id);
  return [id, { name: REGION_NAMES[id], bonus: REGION_BONUS, from: ROAD[i]?.from, to: i >= 0 ? (ROAD[i + 1]?.from ?? 14) - 1 : undefined, champs: championsOf(id) }];
}));

const DEMO: MapPlayer[] = [
  { puuid: "a", name: "Maaxim", xp: 2900, level: 6, cards: 9, mvps: 3, me: true, bestChamp: { id: "Jinx", name: "Jinx", level: 4 }, region: "demacia", seen: ["taverne", "quais", "temple"] },
  { puuid: "b", name: "Kévin", xp: 4100, level: 7, cards: 11, mvps: 4 },
  { puuid: "c", name: "Lulu Enjoyer", xp: 1500, level: 4, cards: 6, mvps: 1 },
  { puuid: "d", name: "TopDiff", xp: 700, level: 2, cards: 4, mvps: 0 },
  { puuid: "e", name: "LePalouf", xp: 2700, level: 6, cards: 3, mvps: 2 },
];

export default function MapLab() {
  const [theme] = useTheme();
  const [night, setNight] = useState<boolean>();
  useEffect(() => {
    const q = new URLSearchParams(location.search).get("mode");
    if (q) setNight(q === "nuit");
  }, []);
  return (
    <main style={{ padding: 16, maxWidth: 1400, margin: "0 auto" }}>
      <VillaMap
        players={DEMO.map((p, i) => ({ ...p, avatar: `https://ddragon.leagueoflegends.com/cdn/15.1.1/img/profileicon/${[4568, 5300, 588, 29, 7][i]}.png` }))}
        dex={23}
        milestones={[{ n: 15, label: "Un champion au hasard pour chacun", done: true }, { n: 30, label: "Un jeton « Choix du mode » pour chacun", done: false }, { n: 50, label: "Trophée de la villa", done: false }]}
        night={night ?? theme === "dark"}
        spots={mapSpotsView({ config: { startTime: 1 } as never })}
        regions={REGIONS}
      />
    </main>
  );
}
