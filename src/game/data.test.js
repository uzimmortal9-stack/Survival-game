import { describe, expect, it } from 'vitest';
import { canCraft, craftRecipe, RECIPES } from './data.js';
import { formatTime, terrainHeight } from '../engine/math.js';

describe('crafting economy', () => {
  it('requires every ingredient', () => {
    const fire = RECIPES.find((r) => r.id === 'campfire');
    expect(canCraft(fire, { wood: 5, stone: 2 })).toBe(false);
    expect(canCraft(fire, { wood: 5, stone: 3 })).toBe(true);
  });
  it('spends resources and grants output atomically', () => {
    const ammo = RECIPES.find((r) => r.id === 'ammo');
    expect(craftRecipe(ammo, { scrap: 3, stone: 2, ammo: 1 })).toEqual({ scrap: 1, stone: 1, ammo: 9 });
  });
});

describe('world utilities', () => {
  it('keeps the spawn clearing flat', () => expect(terrainHeight(0, 0)).toBeCloseTo(0));
  it('formats wrapped military time', () => { expect(formatTime(61)).toBe('01:01'); expect(formatTime(1441)).toBe('00:01'); });
});
