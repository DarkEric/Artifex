/**
 * Dialog to start crafting: select recipe and actor, validate ingredients/tools, add to queue.
 * Uses DialogV2 (no V1 Application).
 */

import { getRecipes, addJobToQueue, generateId, itemMatchesReference } from "../lib/data.mjs";
import { postArtifexChatMessage, buildCraftStartHtml } from "../lib/chat.mjs";

function escapeHtml(str) {
  if (typeof foundry?.utils?.escapeHtml === "function") return foundry.utils.escapeHtml(str);
  const s = String(str ?? "");
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function checkRequirements(actor, recipe) {
  if (!actor.items) return { canStart: false, message: game.i18n.localize("Artifex.NoItems") };
  if (recipe.toolsUuid) {
    try {
      const ref = await fromUuid(recipe.toolsUuid);
      const hasTool = ref && actor.items.some((i) => itemMatchesReference(i, ref));
      if (!hasTool) {
        const name = ref?.name ?? recipe.toolsUuid;
        return { canStart: false, message: game.i18n.format("Artifex.MissingTool", { name }) };
      }
    } catch (_e) {
      return { canStart: false, message: game.i18n.localize("Artifex.MissingToolGeneric") };
    }
  }
  for (const ing of recipe.ingredients || []) {
    const need = ing.quantity ?? 1;
    let have = 0;
    let ref = null;
    try {
      ref = await fromUuid(ing.itemUuid);
    } catch (_e) {}
    for (const item of actor.items) {
      if (ref && itemMatchesReference(item, ref)) {
        have += parseInt(item.system?.quantity, 10) || 1;
      }
    }
    if (have < need) {
      const name = ref?.name ?? ing.itemUuid;
      return { canStart: false, message: game.i18n.format("Artifex.MissingIngredient", { name, need, have }) };
    }
  }
  return { canStart: true, message: "" };
}

function buildContent(initialRecipe) {
  const recipes = getRecipes();
  const actors = game.actors?.contents ?? [];
  const filteredActors = actors.filter((a) => a.isOwner || game.user.isGM);
  return `
    <form class="artifex-start-craft-form">
      <div class="artifex-form-group">
        <label>${game.i18n.localize("Artifex.Recipe")}</label>
        <select name="recipeId">
          <option value="">— ${game.i18n.localize("Artifex.SelectRecipe")} —</option>
          ${recipes.map((r) => `<option value="${escapeHtml(r.id)}" ${initialRecipe?.id === r.id ? "selected" : ""}>${escapeHtml(r.name)}</option>`).join("")}
        </select>
      </div>
      <div class="artifex-form-group">
        <label>${game.i18n.localize("Artifex.Crafter")}</label>
        <select name="actorId">
          <option value="">— ${game.i18n.localize("Artifex.SelectActor")} —</option>
          ${filteredActors.map((a) => `<option value="${escapeHtml(a.uuid)}">${escapeHtml(a.name)}</option>`).join("")}
        </select>
      </div>
    </form>
  `;
}

/**
 * Start Craft dialog (DialogV2). Construct with { recipe } then call render(true) to show.
 */
export class StartCraftDialog {
  constructor({ recipe = null } = {}) {
    this.initialRecipe = recipe ?? null;
  }

  render(force = false) {
    const content = buildContent(this.initialRecipe);
    const DialogV2 = foundry.applications.api.DialogV2;
    return DialogV2.wait({
      window: { title: game.i18n.localize("Artifex.CreateItem") },
      content,
      buttons: [
        {
          action: "start",
          label: game.i18n.localize("Artifex.StartCraft"),
          icon: "fas fa-hammer",
          default: true,
          callback: async (event, button, dialog) => {
            const form = button?.form;
            if (!form) return;
            const recipeId = form.querySelector?.("[name=recipeId]")?.value;
            const actorUuid = form.querySelector?.("[name=actorId]")?.value;
            if (!recipeId || !actorUuid) {
              ui.notifications?.warn(game.i18n.localize("Artifex.SelectRecipeAndActor"));
              return;
            }
            const recipe = getRecipes().find((r) => r.id === recipeId);
            const actor = await fromUuid(actorUuid);
            if (!recipe || !actor) return;
            const { canStart, message } = await checkRequirements(actor, recipe);
            if (!canStart) {
              ui.notifications?.warn(message);
              return;
            }
            const job = {
              jobId: generateId(),
              recipeId: recipe.id,
              recipeSnapshot: foundry.utils.duplicate(recipe),
              actorUuid: actor.uuid,
              successCount: 0,
              requiredSuccesses: recipe.requiredSuccesses ?? 1,
              status: "active"
            };
            await addJobToQueue(job, true);
            ui.notifications?.info(game.i18n.format("Artifex.JobAdded", { name: recipe.name }));
            let resultItem = { name: recipe.name };
            try {
              const ref = await fromUuid(recipe.resultItemUuid);
              if (ref) resultItem = { name: ref.name, img: ref.img, uuid: ref.uuid };
            } catch (_e) {}
            const startMsg = buildCraftStartHtml(recipe.name, resultItem);
            await postArtifexChatMessage(startMsg, { actor });
          }
        },
        {
          action: "cancel",
          label: game.i18n.localize("Cancel"),
          icon: "fas fa-times"
        }
      ]
    });
  }
}
