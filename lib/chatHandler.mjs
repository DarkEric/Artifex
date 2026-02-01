/**
 * Handle clicks on the rest-craft chat message buttons and artifex item cards in chat.
 * Also appends DC and pass/fail to crafting roll messages when _pendingCraftCheck is set.
 */

import { runRestCraftCycle } from "./longRest.mjs";

function getCraftRollResultLine(dc, total) {
  const success = typeof total === "number" && total >= dc;
  const resultKey = success ? "Artifex.RollResultSuccess" : "Artifex.RollResultFailure";
  return game.i18n.format("Artifex.RollResultLine", {
    dc: String(dc),
    total: String(total),
    result: game.i18n.localize(resultKey)
  });
}

export function registerChatMessageHandler() {
  Hooks.on("createChatMessage", (message, options, userId) => {
    const pending = game.artifex?._pendingCraftCheck;
    if (!pending) return;
    const rolls = message.rolls;
    if (!rolls?.length) return;
    const roll = rolls[0];
    const total = roll?.total ?? roll?._total;
    if (typeof total !== "number") return;
    const { dc } = pending;
    const line = getCraftRollResultLine(dc, total);
    const extra = `<p class="artifex-roll-dc-result">${line.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`;
    message.update({ content: (message.content ?? "") + extra }).catch(() => {});
    delete game.artifex._pendingCraftCheck;
  });

  Hooks.on("renderChatMessageHTML", (message, html, context) => {
    const restCraft = message.getFlag?.("artifex", "restCraft");
    if (!restCraft) return;
    const restingActorUuid = message.getFlag?.("artifex", "restingActorUuid") ?? null;
    const restBtns = html?.querySelector?.(".rest-craft-buttons");
    if (restBtns) {
      restBtns.querySelectorAll("button[data-action]").forEach((btn) => {
        btn.addEventListener("click", async (e) => {
          e.preventDefault();
          if (!game.user.isGM) return;
          await runRestCraftCycle(e.currentTarget.dataset.action, restingActorUuid);
        });
      });
    }
  });

  document.body.addEventListener("click", async (e) => {
    const card = e.target.closest?.(".artifex-chat-card[data-uuid]");
    if (!card) return;
    e.preventDefault();
    const uuid = card.getAttribute("data-uuid");
    if (uuid) {
      try {
        const doc = await fromUuid(uuid);
        if (doc?.sheet) doc.sheet.render(true);
      } catch (_e) {}
    }
  });
}
