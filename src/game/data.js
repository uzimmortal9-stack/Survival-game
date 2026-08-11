export const RECIPES = [
  { id: 'bandage', name: 'Field Bandage', icon: '+', description: 'Restores 38 health. Hotkey 4.', cost: { scrap: 2 }, result: { medkit: 1 } },
  { id: 'ammo', name: 'Rifle Cartridges', icon: '⌁', description: 'Eight handmade hunting rounds.', cost: { scrap: 2, stone: 1 }, result: { ammo: 8 } },
  { id: 'campfire', name: 'Campfire', icon: '♨', description: 'Warmth, cooking and a safe glow.', cost: { wood: 5, stone: 3 }, placeable: true },
  { id: 'barricade', name: 'Spike Barricade', icon: '╱╲', description: 'Blocks and wounds approaching infected.', cost: { wood: 4, scrap: 1 }, placeable: true },
  { id: 'axeUpgrade', name: 'Reinforced Axe', icon: '⌐', description: 'Permanent +45% harvesting damage.', cost: { wood: 3, stone: 4, scrap: 2 }, unique: true },
  { id: 'beacon', name: 'Emergency Beacon', icon: '⌁', description: 'Call for extraction. Survive until dawn.', cost: { scrap: 8, stone: 3 }, unique: true, placeable: true },
];

export const QUESTS = [
  { title: 'FIRST THINGS FIRST', detail: 'Gather 4 wood and 3 stone', target: 7 },
  { title: 'A LIGHT IN THE DARK', detail: 'Craft a campfire before nightfall', target: 1 },
  { title: 'EMPTY STOMACHS', detail: 'Hunt wildlife and collect 2 food', target: 2 },
  { title: 'NO SAFE ROADS', detail: 'Eliminate 5 infected', target: 5 },
  { title: 'LAST SIGNAL', detail: 'Salvage scrap and craft the beacon', target: 1 },
  { title: 'HOLD THE LINE', detail: 'Keep Maya alive until sunrise', target: 1 },
];

export const INITIAL_INVENTORY = Object.freeze({
  wood: 0, stone: 0, scrap: 0, food: 0, medkit: 1, ammo: 8,
});

export function canCraft(recipe, inventory, crafted = new Set()) {
  if (recipe.unique && crafted.has(recipe.id)) return false;
  return Object.entries(recipe.cost).every(([key, amount]) => (inventory[key] || 0) >= amount);
}

export function craftRecipe(recipe, inventory) {
  const next = { ...inventory };
  for (const [key, amount] of Object.entries(recipe.cost)) next[key] -= amount;
  for (const [key, amount] of Object.entries(recipe.result || {})) next[key] = (next[key] || 0) + amount;
  return next;
}
