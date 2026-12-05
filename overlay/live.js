// Reads the official League of Legends "Live Client Data" API, served by the game on this PC.
// The game uses a self-signed certificate on 127.0.0.1, so only this request skips the check.
const https = require("https");

const agent = new https.Agent({ rejectUnauthorized: false });

function getGame(timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = https.get("https://127.0.0.1:2999/liveclientdata/allgamedata", { agent, timeout: timeoutMs }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        return resolve(undefined);
      }
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c) => (body += c));
      res.on("end", () => {
        try {
          const data = JSON.parse(body);
          // While loading, the API answers without players.
          resolve(data && Array.isArray(data.allPlayers) && data.allPlayers.length ? data : undefined);
        } catch {
          resolve(undefined);
        }
      });
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve(undefined));
  });
}

/** A fake game, to try the overlay without launching League. */
function demoGame(t) {
  const k = Math.min(9, Math.floor(t / 40));
  const p = (name, team, champ, kills, deaths, assists, cs) => ({
    championName: champ, riotId: `${name}#DEMO`, riotIdGameName: name, summonerName: name, team, position: "MIDDLE",
    scores: { kills, deaths, assists, creepScore: cs, wardScore: 8 },
  });
  return {
    activePlayer: { riotId: "__ME__#DEMO", riotIdGameName: "__ME__" },
    allPlayers: [p("__ME__", "ORDER", "Ahri", k, 1, 4, 40 + t), p("Ally", "ORDER", "Garen", 2, 2, 3, 80), p("Foe", "CHAOS", "Zed", 1, k, 0, 90)],
    events: { Events: [
      { EventName: "FirstBlood", EventTime: 150, Recipient: "__ME__" },
      { EventName: "ChampionKill", EventTime: 150, KillerName: "__ME__", VictimName: "Foe", Assisters: [] },
      ...(k >= 2 ? [{ EventName: "Multikill", EventTime: 200, KillerName: "__ME__", KillStreak: 2 }] : []),
    ] },
    gameData: { gameMode: "CLASSIC", gameTime: 300 + t * 6 },
  };
}

module.exports = { getGame, demoGame };
