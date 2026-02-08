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

function finishPendingCraftCheck(pending) {
  if (game.artifex?.hasOwnProperty?.("_pendingCraftCheck")) delete game.artifex._pendingCraftCheck;
}

export function registerChatMessageHandler() {
  Hooks.on("createChatMessage", (message, options, userId) => {
    const pending = game.artifex?._pendingCraftCheck;
    if (!pending) return;
    const rolls = message.rolls;
    if (!rolls?.length) return;
    const total = rolls[0]?.total ?? rolls[0]?._total;
    if (typeof total !== "number") return;
    pending.messageId = message.id;
    pending.totalFromMessage = total;
    pending.messageContent = message.content ?? "";
  });

  Hooks.on("dnd5e.rollToolCheck", (rolls, data) => {
    const pending = game.artifex?._pendingCraftCheck;
    if (!pending?.messageId) return;
    const roll = Array.isArray(rolls) ? rolls[0] : rolls;
    const total = roll?.total ?? roll?._total ?? pending.totalFromMessage;
    if (typeof total !== "number") {
      finishPendingCraftCheck(pending);
      return;
    }
    const line = getCraftRollResultLine(pending.dc, total);
    const extra = `<p class="artifex-roll-dc-result">${line.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`;
    const msg = game.messages.get(pending.messageId);
    if (msg) msg.update({ content: (pending.messageContent ?? msg.content ?? "") + extra }).catch(() => {});
    finishPendingCraftCheck(pending);
  });

  Hooks.on("dnd5e.rollSkill", (rolls, data) => {
    const pending = game.artifex?._pendingCraftCheck;
    if (!pending?.messageId) return;
    const roll = Array.isArray(rolls) ? rolls[0] : rolls;
    const total = roll?.total ?? roll?._total ?? pending.totalFromMessage;
    if (typeof total !== "number") {
      finishPendingCraftCheck(pending);
      return;
    }
    const line = getCraftRollResultLine(pending.dc, total);
    const extra = `<p class="artifex-roll-dc-result">${line.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`;
    const msg = game.messages.get(pending.messageId);
    if (msg) msg.update({ content: (pending.messageContent ?? msg.content ?? "") + extra }).catch(() => {});
    finishPendingCraftCheck(pending);
  });

  Hooks.on("dnd5e.rollToolCheckV2", (rolls, data) => {
    const pending = game.artifex?._pendingCraftCheck;
    if (!pending?.messageId) return;
    const roll = Array.isArray(rolls) ? rolls[0] : rolls;
    const total = roll?.total ?? roll?._total ?? pending.totalFromMessage;
    if (typeof total !== "number") {
      finishPendingCraftCheck(pending);
      return;
    }
    const line = getCraftRollResultLine(pending.dc, total);
    const extra = `<p class="artifex-roll-dc-result">${line.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`;
    const msg = game.messages.get(pending.messageId);
    if (msg) msg.update({ content: (pending.messageContent ?? msg.content ?? "") + extra }).catch(() => {});
    finishPendingCraftCheck(pending);
  });
  Hooks.on("dnd5e.rollSkillV2", (rolls, data) => {
    const pending = game.artifex?._pendingCraftCheck;
    if (!pending?.messageId) return;
    const roll = Array.isArray(rolls) ? rolls[0] : rolls;
    const total = roll?.total ?? roll?._total ?? pending.totalFromMessage;
    if (typeof total !== "number") {
      finishPendingCraftCheck(pending);
      return;
    }
    const line = getCraftRollResultLine(pending.dc, total);
    const extra = `<p class="artifex-roll-dc-result">${line.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`;
    const msg = game.messages.get(pending.messageId);
    if (msg) msg.update({ content: (pending.messageContent ?? msg.content ?? "") + extra }).catch(() => {});
    finishPendingCraftCheck(pending);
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
