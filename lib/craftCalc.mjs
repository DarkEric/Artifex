/**
 * Crafting probability calculation (matches calc.py logic).
 * With critical 20 = 2 successes, advantage/disadvantage.
 *
 * @param {number} dc
 * @param {number} modifier
 * @param {number} requiredSuccesses
 * @param {boolean} [advantage=false]
 * @param {boolean} [disadvantage=false]
 * @param {boolean} [critDouble] Whether nat 20 counts as 2 successes (default: from game setting)
 * @returns {{ avgRolls: number, chanceAnySuccess: number, chanceCrit: number }}
 */
export function calculateCraftingWithCrits(dc, modifier, requiredSuccesses, advantage = false, disadvantage = false, critDouble = null) {
  if (critDouble == null) critDouble = !!game.settings?.get?.("artifex", "critical20DoubleSuccess");
  function getProb(target) {
    const p = (21 - target) / 20;
    return Math.max(0, Math.min(1, p));
  }

  let pNormalSuccess = getProb(dc - modifier);
  let pCrit = 0.05;

  if (advantage) {
    pNormalSuccess = 1 - (1 - pNormalSuccess) ** 2;
    pCrit = 1 - 0.95 ** 2;
  } else if (disadvantage) {
    pNormalSuccess = pNormalSuccess ** 2;
    pCrit = 0.05 ** 2;
  }

  const expectedValuePerRoll = critDouble ? pNormalSuccess + pCrit : pNormalSuccess;
  const avgRolls = expectedValuePerRoll > 0 ? requiredSuccesses / expectedValuePerRoll : Infinity;

  return {
    avgRolls: Math.round(avgRolls * 100) / 100,
    chanceAnySuccess: Math.round(pNormalSuccess * 1000) / 10,
    chanceCrit: Math.round(pCrit * 1000) / 10
  };
}
