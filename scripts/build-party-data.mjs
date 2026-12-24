// Builds party/data.json for Territory: Trivia Night from the repo's map,
// adjacency, region and state-question data.
// Run: node --experimental-strip-types scripts/build-party-data.mjs
import { readFileSync, writeFileSync } from "node:fs";
import atlas from "../data/us-states.ts";

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const { adjacency } = read("../data/adjacency.json");
const { regions } = read("../data/regions.json");
const { questions: bank } = read("../data/question-bank.json");

const NAMES = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado",
  CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho",
  IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana",
  ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi",
  MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
  NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma",
  OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota",
  TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington",
  WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};

// Small northeastern states get their army badge in a labelled column to the
// right of the map, joined to the state by a leader line.
const LEADERS = { VT: 104, NH: 148, MA: 192, RI: 236, CT: 280, NJ: 324, DE: 368, MD: 412 };

const regionOf = {};
for (const [region, ids] of Object.entries(regions)) for (const id of ids) regionOf[id] = region;

const states = {};
for (const id of Object.keys(NAMES)) {
  states[id] = {
    name: NAMES[id],
    region: regionOf[id],
    adj: adjacency[id],
    path: atlas.paths[id],
    c: atlas.centroids[id],
    ...(LEADERS[id] ? { leader: [1000, LEADERS[id]] } : {}),
  };
}

// Only multiple-choice state questions work for timed head-to-head battles.
const stateQuestions = [];
for (const [st, list] of Object.entries(bank)) {
  list.forEach((item, index) => {
    if (item.f !== "mc") return;
    stateQuestions.push({
      id: `${st}-${index}`,
      st,
      s: item.sport,
      d: item.t,
      q: item.q,
      a: item.a,
      w: item.o.filter((option) => option !== item.a),
    });
  });
}

writeFileSync(
  new URL("../party/data.json", import.meta.url),
  JSON.stringify({ viewBox: atlas.viewBox, states, regions, stateQuestions }),
);
console.log(`party/data.json: ${Object.keys(states).length} states, ${stateQuestions.length} state questions`);
