/**
 * Long rest hook: when a player takes a long rest, post a chat message for the GM
 * with three buttons: skip cycle, craft only resting, craft all.
 */

import { getQueue, incrementJobSuccess } from "./data.mjs";
import { rollRecipeCheck } from "./roll.mjs";
import { postArtifexChatMessage, buildCraftProgressHtml } from "./chat.mjs";

const MESSAGE_FLAG = "artifex.restCraftChoice";

/**
 * Called when dnd5e.longRest fires. Creates a chat message for the GM (whisper) with three buttons.
 * Runs regardless of who initiated the rest (player or GM) so GM always gets the prompt.
 */
export function onLongRest(actor, config) {
  createRestCraftMessage(actor);
}

/**
 * Create a ChatMessage with three buttons for the GM.
 * @param {Actor5e} restingActor - The actor who just took a long rest (for "craft only resting").
 */
export function createRestCraftMessage(restingActor) {
  const queue = getQueue().filter((j) => j.status === "active");
  if (queue.length === 0) return;

  const content = `
    <div class="artifex-rest-craft-message">
      <p>${game.i18n.localize("Artifex.RestCraftPrompt")}</p>
      <div class="rest-craft-buttons">
        <button type="button" data-action="skip">${game.i18n.localize("Artifex.SkipCycle")}</button>
        <button type="button" data-action="resting-only">${game.i18n.localize("Artifex.CraftRestingOnly")}</button>
        <button type="button" data-action="all">${game.i18n.localize("Artifex.CraftAll")}</button>
      </div>
    </div>
  `;

  const gmIds = game.users.filter((u) => u.isGM).map((u) => u.id);
  ChatMessage.create({
    content,
    speaker: restingActor ? ChatMessage.getSpeaker({ actor: restingActor, alias: restingActor.name }) : { alias: "Game" },
    whisper: gmIds.length > 0 ? gmIds : undefined,
    flags: {
      artifex: {
        restCraft: true,
        restingActorUuid: restingActor?.uuid ?? null
      }
    }
  });
}

/**
 * Run one craft cycle: one check per actor (first active job per actor).
 * @param {"skip"|"resting-only"|"all"} choice
 * @param {string} [restingActorUuid] - For "resting-only", only this actor's jobs.
 */
export async function runRestCraftCycle(choice, restingActorUuid) {
  if (choice === "skip") return;
  const queue = getQueue().filter((j) => j.status === "active");
  if (queue.length === 0) return;

  let jobsToRun = queue;
  if (choice === "resting-only" && restingActorUuid) {
    jobsToRun = queue.filter((j) => j.actorUuid === restingActorUuid);
  }

  const byActor = new Map();
  for (const j of jobsToRun) {
    if (!byActor.has(j.actorUuid)) byActor.set(j.actorUuid, []);
    byActor.get(j.actorUuid).push(j);
  }

  for (const [, jobs] of byActor) {
    const job = jobs[0];
    const actor = await fromUuid(job.actorUuid);
    if (!actor) continue;
    const dc = job.recipeSnapshot?.dc ?? 10;
    const { roll, total, isCritical20 } = await rollRecipeCheck(actor, job.recipeSnapshot);
    if (roll && typeof total === "number" && total >= dc) {
      const critDouble = !!game.settings.get("artifex", "critical20DoubleSuccess");
      const successCount = isCritical20 && critDouble ? 2 : 1;
      const completed = await incrementJobSuccess(job.jobId, successCount);
      if (!completed) {
        const nextCount = job.successCount + successCount;
        let resultItem = { name: job.recipeSnapshot?.name ?? job.recipeId };
        try {
          const ref = await fromUuid(job.recipeSnapshot?.resultItemUuid);
          if (ref) resultItem = { name: ref.name, img: ref.img, uuid: ref.uuid };
        } catch (_e) {}
        const recipeName = job.recipeSnapshot?.name ?? job.recipeId;
        const progressMsg = buildCraftProgressHtml(recipeName, nextCount, job.requiredSuccesses, resultItem);
        await postArtifexChatMessage(progressMsg, { actor });
      }
    }
  }
}
