// levels.js — the five depths of the sunken maze.
//
// Each depth is larger, darker and better guarded than the one above it, and
// each has its own stone palette so the descent reads at a glance: mossy
// green threshold, flooded teal, ember-lit vault, violet crystal dark, and
// finally the drowned heart where the water itself seems to glow.

export const DEPTHS = [
  {
    name: 'Depth I',
    title: 'The Mossy Threshold',
    cols: 15,
    rows: 11,
    sentinels: 1,
    gems: 6,
    traps: 3,
    loopChance: 0.12,
    lantern: 4.6,
    par: 75,
    palette: {
      floorA: '#2c4438', floorB: '#243a30', floorLine: 'rgba(10,20,14,0.55)',
      wallTop: '#4d6b57', wallFace: '#33493b', wallEdge: '#6f927b',
      moss: 'rgba(120,190,110,0.5)', water: 'rgba(90,180,190,0.20)',
      accent: '#9fe8a8', fog: 'rgba(2,8,6,',
    },
  },
  {
    name: 'Depth II',
    title: 'The Flooded Galleries',
    cols: 19,
    rows: 13,
    sentinels: 2,
    gems: 9,
    traps: 6,
    loopChance: 0.1,
    lantern: 4.3,
    par: 110,
    palette: {
      floorA: '#23424c', floorB: '#1c3741', floorLine: 'rgba(6,18,24,0.55)',
      wallTop: '#3d6472', wallFace: '#294854', wallEdge: '#5d8b9b',
      moss: 'rgba(90,200,180,0.42)', water: 'rgba(80,190,220,0.30)',
      accent: '#8fe3d4', fog: 'rgba(2,7,10,',
    },
  },
  {
    name: 'Depth III',
    title: 'The Ember Vault',
    cols: 23,
    rows: 15,
    sentinels: 3,
    gems: 12,
    traps: 10,
    loopChance: 0.09,
    lantern: 4.0,
    par: 150,
    palette: {
      floorA: '#453128', floorB: '#3a2921', floorLine: 'rgba(24,12,6,0.55)',
      wallTop: '#6b4a38', wallFace: '#4c3427', wallEdge: '#96684c',
      moss: 'rgba(230,150,80,0.35)', water: 'rgba(255,140,60,0.16)',
      accent: '#ffb84d', fog: 'rgba(10,4,2,',
    },
  },
  {
    name: 'Depth IV',
    title: 'The Violet Dark',
    cols: 27,
    rows: 17,
    sentinels: 4,
    gems: 15,
    traps: 14,
    loopChance: 0.08,
    lantern: 3.8,
    par: 195,
    palette: {
      floorA: '#332b4a', floorB: '#2a2340', floorLine: 'rgba(12,8,28,0.55)',
      wallTop: '#4f4274', wallFace: '#382e55', wallEdge: '#7768a8',
      moss: 'rgba(180,140,255,0.4)', water: 'rgba(150,120,255,0.22)',
      accent: '#c9a8ff', fog: 'rgba(5,3,12,',
    },
  },
  {
    name: 'Depth V',
    title: 'The Drowned Heart',
    cols: 31,
    rows: 19,
    sentinels: 5,
    gems: 18,
    traps: 18,
    loopChance: 0.07,
    lantern: 3.6,
    par: 250,
    palette: {
      floorA: '#173c3a', floorB: '#12302f', floorLine: 'rgba(4,20,20,0.6)',
      wallTop: '#2b5c58', wallFace: '#1d423f', wallEdge: '#47857e',
      moss: 'rgba(110,255,220,0.45)', water: 'rgba(90,255,225,0.30)',
      accent: '#7dffdf', fog: 'rgba(1,8,8,',
    },
  },
];

/** Score values, kept together so the HUD and the tally agree. */
export const SCORE = {
  gem: 100,
  key: 250,
  heart: 150,
  oil: 60,
  scroll: 60,
  depthClear: 500,
  heartKept: 200,
  parSecond: 5,
};
