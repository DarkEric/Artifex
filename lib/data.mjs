/**
 * Data model: Recipe, CraftingJob, and queue helpers.
 */

import { postArtifexChatMessage, buildCraftCompletedHtml } from "./chat.mjs";

/** @typedef {Object} Recipe
 * @property {string} id
 * @property {string} name
 * @property {string} resultItemUuid
 * @property {{ itemUuid: string, quantity: number }[]} ingredients
 * @property {string} [toolsUuid]
 * @property {string} [skillId] legacy: used when checkType is missing
 * @property {"skill"|"tool"} [checkType] "skill" = use checkSkillId, "tool" = use checkToolUuid
 * @property {string} [checkSkillId] dnd5e skill id when checkType === "skill"
 * @property {string} [checkToolId] CONFIG.DND5E.tools id when checkType === "tool"
 * @property {string} [checkToolUuid] item uuid when checkType === "tool"
 * @property {number} dc
 * @property {number} requiredSuccesses
 * @property {number} [estimatedModifier] For craft estimate display
 * @property {boolean} [advantage] Roll with advantage
 * @property {boolean} [disadvantage] Roll with disadvantage
 */

/** @typedef {Object} CraftingJob
 * @property {string} jobId
 * @property {string} recipeId
 * @property {Recipe} recipeSnapshot
 * @property {string} actorUuid
 * @property {number} successCount
 * @property {number} requiredSuccesses
 * @property {"active"|"cancelled"|"completed"} status
 */

/**
 * Normalize name for comparison: strip [suffix], lowercase, collapse apostrophes.
 * @param {string} s
 * @returns {string}
 */
function normName(s) {
  return (s ?? "")
    .replace(/\s*\[[^\]]*\]\s*$/, "")
    .replace(/'/g, "")
    .trim()
    .toLowerCase();
}

/**
 * Return true if an actor item matches a reference (same doc, sourceId, or name including localized).
 * @param {Item} actorItem
 * @param {{ uuid?: string, name?: string, sourceId?: string }} ref Document from fromUuid
 * @returns {boolean}
 */
export function itemMatchesReference(actorItem, ref) {
  if (!ref) return false;
  if (actorItem.uuid === ref.uuid) return true;
  if (actorItem.sourceId === ref.uuid || (ref.sourceId && actorItem.sourceId === ref.sourceId)) return true;
  const a = (actorItem.name ?? "").trim();
  const b = (ref.name ?? "").trim();
  if (a === b) return true;
  if (normName(a) === normName(b)) return true;
  const keyA = (a.match(/\s*\[([^\]]+)\]\s*$/) || [])[1];
  const keyB = (b.match(/\s*\[([^\]]+)\]\s*$/) || [])[1];
  const keyNorm = (k) => (k ?? "").replace(/'/g, "").trim().toLowerCase();
  if (keyA && keyB && keyNorm(keyA) === keyNorm(keyB)) return true;
  if (keyA && keyNorm(keyA) === normName(b)) return true;
  if (keyB && normName(a) === keyNorm(keyB)) return true;
  return false;
}

/**
 * Generate a unique id for recipes/jobs.
 */
export function generateId() {
  return foundry.utils.randomID(16);
}

/**
 * Get recipes from settings.
 * @returns {Recipe[]}
 */
export function getRecipes() {
  const data = game.settings.get("artifex", "recipes");
  return Array.isArray(data?.list) ? data.list : [];
}

/**
 * Save recipes to settings.
 * @param {Recipe[]} list
 * @returns {Promise<void>}
 */
export function setRecipes(list) {
  return game.settings.set("artifex", "recipes", { list });
}

/**
 * Get crafting queue from settings.
 * @returns {CraftingJob[]}
 */
export function getQueue() {
  const data = game.settings.get("artifex", "craftingQueue");
  return Array.isArray(data?.list) ? data.list : [];
}

/**
 * Save crafting queue to settings.
 * @param {CraftingJob[]} list
 */
export function setQueue(list) {
  game.settings.set("artifex", "craftingQueue", { list });
}

/**
 * Add a job to the queue and optionally deduct ingredients from actor (option A).
 * @param {CraftingJob} job
 * @param {boolean} deductIngredients
 * @returns {Promise<boolean>} false if deduct failed
 */
export async function addJobToQueue(job, deductIngredients = true) {
  const queue = getQueue();
  queue.push(job);
  await setQueue(queue);
  if (deductIngredients && job.recipeSnapshot?.ingredients?.length) {
    const actor = await fromUuid(job.actorUuid);
    if (!actor?.items) return true;
    for (const ing of job.recipeSnapshot.ingredients) {
      const need = ing.quantity ?? 1;
      let ref = null;
      try {
        ref = await fromUuid(ing.itemUuid);
      } catch (_e) {}
      const candidates = ref ? actor.items.filter((i) => itemMatchesReference(i, ref)) : [];
      let remaining = need;
      for (const item of candidates) {
        if (remaining <= 0) break;
        const q = Math.max(1, parseInt(item.system?.quantity, 10) || 1);
        const take = Math.min(remaining, q);
        if (take >= q) await item.delete();
        else await item.update({ "system.quantity": q - take });
        remaining -= take;
      }
      if (remaining > 0) return false;
    }
  }
  return true;
}

/**
 * Return ingredients to actor (on cancel).
 * @param {CraftingJob} job
 */
export async function returnIngredients(job) {
  if (!job.recipeSnapshot?.ingredients?.length) return;
  const actor = await fromUuid(job.actorUuid);
  if (!actor) return;
  for (const ing of job.recipeSnapshot.ingredients) {
    const quantity = ing.quantity ?? 1;
    try {
      const ref = await fromUuid(ing.itemUuid);
      const doc = ref?.document ?? ref;
      const itemData = doc?.toObject?.() ?? (ref?.toDocument?.()?.toObject?.());
      if (itemData) {
        foundry.utils.setProperty(itemData, "system.quantity", quantity);
        delete itemData._id;
        await actor.createEmbeddedDocuments("Item", [itemData]);
      } else {
        const name = ref?.name ?? "Unknown Item";
        await actor.createEmbeddedDocuments("Item", [{
          name,
          type: "loot",
          system: { quantity }
        }]);
      }
    } catch (_e) {
      await actor.createEmbeddedDocuments("Item", [{
        name: "Unknown Item",
        type: "loot",
        system: { quantity }
      }]);
    }
  }
}

/**
 * Remove job from queue and optionally return ingredients.
 * @param {string} jobId
 * @param {boolean} returnIng
 */
export async function cancelJob(jobId, returnIng = true) {
  let queue = getQueue();
  const job = queue.find(j => j.jobId === jobId);
  if (!job) return;
  queue = queue.map(j => j.jobId === jobId ? { ...j, status: "cancelled" } : j);
  await setQueue(queue);
  if (returnIng) await returnIngredients(job);
}

/**
 * Mark job completed: create result item on actor and set job status to "completed" (stays visible in queue).
 * @param {string} jobId
 */
export async function completeJob(jobId) {
  const queue = getQueue();
  const job = queue.find(j => j.jobId === jobId);
  if (!job) return;
  const actor = await fromUuid(job.actorUuid);
  if (!actor) return;
  let createdItem = null;
  try {
    const ref = await fromUuid(job.recipeSnapshot.resultItemUuid);
    const doc = ref?.document ?? ref;
    const itemData = doc?.toObject?.() ?? (ref?.toDocument?.()?.toObject?.());
    if (itemData) {
      delete itemData._id;
      const created = await actor.createEmbeddedDocuments("Item", [itemData]);
      createdItem = created[0] ? { name: created[0].name, img: created[0].img, uuid: created[0].uuid } : null;
    }
  } catch (_e) {
    console.warn("Artifex: Could not create result item from UUID", job.recipeSnapshot.resultItemUuid);
  }
  const required = job.recipeSnapshot?.requiredSuccesses ?? 1;
  const newQueue = queue.map(j =>
    j.jobId === jobId ? { ...j, status: "completed", successCount: required } : j
  );
  await setQueue(newQueue);
  const recipeName = job.recipeSnapshot?.name ?? job.recipeId;
  const completedMsg = buildCraftCompletedHtml(recipeName, createdItem ?? { name: recipeName }, required);
  await postArtifexChatMessage(completedMsg, { actor });
}

/**
 * Increment success count for a job; complete if reached requiredSuccesses.
 * @param {string} jobId
 * @param {number} [count=1] Number of successes to add (e.g. 2 for critical 20)
 * @returns {Promise<boolean>} true if job just completed
 */
export async function incrementJobSuccess(jobId, count = 1) {
  const queue = getQueue();
  const job = queue.find(j => j.jobId === jobId);
  if (!job || job.status !== "active") return false;
  const next = job.successCount + count;
  if (next >= job.requiredSuccesses) {
    await completeJob(jobId);
    return true;
  }
  const newQueue = queue.map(j => j.jobId === jobId ? { ...j, successCount: next } : j);
  await setQueue(newQueue);
  return false;
}
