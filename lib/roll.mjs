const AUTO_ROLL_DIALOG = { configure: false };

/**
 * Roll recipe check: skill or tool (dnd5e).
 * @param {Actor} actor
 * @param {{ checkType?: string, checkSkillId?: string, checkToolUuid?: string, skillId?: string }} recipeSnapshot
 * @returns {Promise<{ roll: Roll|object|null, total: number }>}
 */
function setPendingCraftCheck(dc, recipeName) {
  if (!game.artifex) game.artifex = {};
  game.artifex._pendingCraftCheck = { dc, recipeName: recipeName ?? "" };
}

function clearPendingCraftCheck() {
  if (game.artifex?.hasOwnProperty?.("_pendingCraftCheck")) delete game.artifex._pendingCraftCheck;
}

export async function rollRecipeCheck(actor, recipeSnapshot) {
  const snap = recipeSnapshot ?? {};
  const checkType = snap.checkType ?? (snap.checkToolUuid || snap.checkToolId ? "tool" : "skill");
  const dc = snap.dc ?? 10;
  const recipeName = snap.name ?? "";
  const autoRoll = !!game.settings.get("artifex", "autoRollChecks");
  const dialogOpts = autoRoll ? AUTO_ROLL_DIALOG : {};

  if (checkType === "tool" && snap.checkToolId && typeof actor.rollToolCheck === "function") {
    try {
      setPendingCraftCheck(dc, recipeName);
      const rolls = await actor.rollToolCheck({ tool: snap.checkToolId }, dialogOpts, {});
      const roll = Array.isArray(rolls) ? rolls[0] : rolls;
      const total = roll?.total ?? roll?._total ?? 0;
      if (!roll) clearPendingCraftCheck();
      return { roll, total };
    } catch (_e) {
      clearPendingCraftCheck();
      return { roll: null, total: 0 };
    }
  }

  if (checkType === "tool" && snap.checkToolUuid) {
    const toolUuid = snap.checkToolUuid;
    try {
      const doc = await fromUuid(toolUuid);
      if (!doc) return { roll: null, total: 0 };
      // Prefer tool item on actor (for proficiency); else use document
      const actorItem = actor.items?.find(
        (i) => i.type === "tool" && (i.uuid === toolUuid || i.sourceId === toolUuid || i.id === doc.id)
      );
      const item = actorItem ?? (doc?.type === "Item" ? doc : null);
      if (item && typeof item.roll === "function") {
        setPendingCraftCheck(dc, recipeName);
        const rolls = await item.roll({}, dialogOpts);
        const roll = Array.isArray(rolls) ? rolls[0] : rolls;
        const total = roll?.total ?? roll?._total ?? 0;
        if (!roll) clearPendingCraftCheck();
        return { roll, total };
      }
      if (typeof actor.rollTool === "function" && item) {
        setPendingCraftCheck(dc, recipeName);
        const rolls = await actor.rollTool({ item }, dialogOpts, {});
        const roll = Array.isArray(rolls) ? rolls[0] : rolls;
        const total = roll?.total ?? roll?._total ?? 0;
        if (!roll) clearPendingCraftCheck();
        return { roll, total };
      }
      // Fallback: ability check using tool's ability or INT
      const ability = item?.system?.ability ?? "int";
      if (typeof actor.rollAbilityTest === "function") {
        setPendingCraftCheck(dc, recipeName);
        const rolls = await actor.rollAbilityTest({ ability }, dialogOpts, {});
        const roll = Array.isArray(rolls) ? rolls[0] : rolls;
        const total = roll?.total ?? roll?._total ?? 0;
        if (!roll) clearPendingCraftCheck();
        return { roll, total };
      }
    } catch (_e) {
      clearPendingCraftCheck();
    }
    return { roll: null, total: 0 };
  }

  const skillId = snap.checkSkillId ?? snap.skillId ?? "arc";
  if (typeof actor.rollSkill !== "function") return { roll: null, total: 0 };
  setPendingCraftCheck(dc, recipeName);
  try {
    const rolls = await actor.rollSkill({ skill: skillId }, dialogOpts, {});
    const roll = Array.isArray(rolls) ? rolls[0] : rolls;
    const total = roll?.total ?? roll?._total ?? 0;
    if (!roll) clearPendingCraftCheck();
    return { roll, total };
  } catch (_e) {
    clearPendingCraftCheck();
    return { roll: null, total: 0 };
  }
}
