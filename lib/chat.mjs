/**
 * Post Artifex crafting messages to chat (start, progress, cancel, completion).
 * Progress shown as circles; messages include item card for the recipe result.
 */

/** Unicode filled circle (●) and empty circle (○) — always visible in chat. */
const CIRCLE_FILLED = "\u25CF";
const CIRCLE_EMPTY = "\u25CB";

/**
 * Build progress circles as Unicode text for chat (● filled, ○ empty). Always visible.
 * @param {number} current
 * @param {number} total
 * @returns {string}
 */
export function buildProgressCirclesText(current, total) {
  const n = Math.max(0, Number(total) || 0);
  const c = Math.max(0, Math.min(Number(current) || 0, n));
  let s = "";
  for (let i = 0; i < n; i++) s += i < c ? CIRCLE_FILLED : CIRCLE_EMPTY;
  return s ? " " + s : "";
}

/**
 * Build a compact item card HTML (image + name, optional link).
 * @param {{ name: string, img?: string, uuid?: string }} item
 * @returns {string}
 */
export function buildItemCardHtml(item) {
  if (!item?.name) return "";
  const name = (item.name ?? "").trim();
  const img = (item.img ?? "").trim() || "icons/svg/item-bag.svg";
  const uuid = (item.uuid ?? "").trim();
  const inner =
    '<img class="artifex-chat-card-img" src="' +
    (img.replace(/"/g, "&quot;")) +
    '" alt="" /><span class="artifex-chat-card-name">' +
    (name.replace(/</g, "&lt;").replace(/>/g, "&gt;")) +
    "</span>";
  const wrap = uuid
    ? '<a class="artifex-chat-card content-link" data-uuid="' + (uuid.replace(/"/g, "&quot;")) + '">' + inner + "</a>"
    : '<span class="artifex-chat-card">' + inner + "</span>";
  return '<div class="artifex-chat-card-wrap">' + wrap + "</div>";
}

/**
 * Build full HTML for crafting start message (title only, no icon; card shows item).
 */
export function buildCraftStartHtml(recipeName, item) {
  const title = game.i18n.localize("Artifex.ChatStarted");
  const card = buildItemCardHtml(item ?? { name: recipeName });
  const safe = (title ?? "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return (
    '<div class="artifex-chat-message">' +
    '<p class="artifex-chat-title">' + safe + "</p>" +
    (card ? '<div class="artifex-chat-body">' + card + "</div>" : "") +
    "</div>"
  );
}

/**
 * Build full HTML for crafting progress message (title, then circles on next line; card shows item).
 */
export function buildCraftProgressHtml(recipeName, current, required, item) {
  const title = game.i18n.localize("Artifex.ChatProgressTitle");
  const circles = buildProgressCirclesText(current, required);
  const card = buildItemCardHtml(item ?? { name: recipeName });
  const safeTitle = (title ?? "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return (
    '<div class="artifex-chat-message">' +
    '<p class="artifex-chat-title">' + safeTitle + "</p>" +
    (circles ? '<p class="artifex-chat-circles-line">' + circles.trim() + "</p>" : "") +
    (card ? '<div class="artifex-chat-body">' + card + "</div>" : "") +
    "</div>"
  );
}

/**
 * Build full HTML for crafting cancelled message (title only, no icon; card shows item).
 */
export function buildCraftCancelHtml(recipeName, item) {
  const title = game.i18n.localize("Artifex.ChatCancelled");
  const card = buildItemCardHtml(item ?? { name: recipeName });
  const safe = (title ?? "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return (
    '<div class="artifex-chat-message">' +
    '<p class="artifex-chat-title">' + safe + "</p>" +
    (card ? '<div class="artifex-chat-body">' + card + "</div>" : "") +
    "</div>"
  );
}

/**
 * Build full HTML for crafting completed message (title, then circles on next line; card shows item).
 * @param {string} recipeName
 * @param {{ name: string, img?: string, uuid?: string } | null} item
 * @param {number} [requiredSuccesses] - for progress circles (all filled)
 */
export function buildCraftCompletedHtml(recipeName, item, requiredSuccesses = 1) {
  const title = game.i18n.localize("Artifex.ChatCompleted");
  const card = buildItemCardHtml(item ?? { name: recipeName });
  const n = Math.max(1, Number(requiredSuccesses) || 1);
  const circles = buildProgressCirclesText(n, n);
  const safeTitle = (title ?? "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return (
    '<div class="artifex-chat-message">' +
    '<p class="artifex-chat-title">' + safeTitle + "</p>" +
    (circles ? '<p class="artifex-chat-circles-line">' + circles.trim() + "</p>" : "") +
    (card ? '<div class="artifex-chat-body">' + card + "</div>" : "") +
    "</div>"
  );
}

/**
 * Post a simple message to chat. Optionally set speaker from actor.
 * @param {string} contentHtml - HTML content
 * @param {{ actor?: Actor }} [options] - optional actor for speaker
 */
export async function postArtifexChatMessage(contentHtml, options = {}) {
  const createData = { content: contentHtml };
  if (options.actor) {
    try {
      createData.speaker = ChatMessage.getSpeaker({ actor: options.actor });
    } catch (_e) {}
  }
  await ChatMessage.create(createData);
}
