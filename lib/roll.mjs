const AUTO_ROLL_DIALOG = { configure: false };

/**
 * Check if roll is a natural 20 (critical).
 * @param {object} roll
 * @returns {boolean}
 */
function isNatural20(roll) {
  if (!roll) return false;
  if (roll.isCritical === true) return true;
  const terms = roll.terms ?? roll.dice;
  if (!Array.isArray(terms)) return false;
  for (const t of terms) {
    if (t?.faces === 20 && Array.isArray(t?.results)) {
      if (t.results.some((r) => r?.result === 20)) return true;
    }
  }
  return false;
}

/**
 * Roll recipe check: skill or tool (dnd5e).
 * @param {Actor} actor
 * @param {{ checkType?: string, checkSkillId?: string, checkToolUuid?: string, skillId?: string }} recipeSnapshot
 * @returns {Promise<{ roll: Roll|object|null, total: number, isCritical20: boolean }>}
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
      return { roll, total, isCritical20: isNatural20(roll) };
    } catch (_e) {
      clearPendingCraftCheck();
      return { roll: null, total: 0, isCritical20: false };
    }
  }

  if (checkType === "tool" && snap.checkToolUuid) {
    const toolUuid = snap.checkToolUuid;
    try {
      const doc = await fromUuid(toolUuid);
      if (!doc) return { roll: null, total: 0 };
      const actorItem = actor.items?.find(
        (i) => i.type === "tool" && (i.uuid === toolUuid || i.sourceId === toolUuid || i.id === doc.id)
      );
      const item = actorItem ?? (doc?.type === "Item" ? doc : null);
      const docUuid = doc?.uuid ?? "";
      const docSourceId = doc?.sourceId ?? docUuid;
      let configToolId = (item?.system?.type?.baseItem && CONFIG.DND5E?.tools?.[item.system.type.baseItem])
        ? item.system.type.baseItem
        : null;
      if (!configToolId && CONFIG.DND5E?.tools && typeof actor.rollToolCheck === "function") {
        configToolId = Object.keys(CONFIG.DND5E.tools).find(
          (k) => {
            const tid = CONFIG.DND5E.tools[k]?.id;
            return tid && (tid === toolUuid || tid === docUuid || tid === docSourceId);
          }
        ) ?? null;
      }
      if (configToolId) {
        setPendingCraftCheck(dc, recipeName);
        const rolls = await actor.rollToolCheck({ tool: configToolId }, dialogOpts, {});
        const roll = Array.isArray(rolls) ? rolls[0] : rolls;
        const total = roll?.total ?? roll?._total ?? 0;
        if (!roll) clearPendingCraftCheck();
        return { roll, total, isCritical20: isNatural20(roll) };
      }
      if (item && typeof item.roll === "function") {
        setPendingCraftCheck(dc, recipeName);
        const rolls = await item.roll({}, dialogOpts);
        const roll = Array.isArray(rolls) ? rolls[0] : rolls;
        const total = roll?.total ?? roll?._total ?? 0;
        if (!roll) clearPendingCraftCheck();
        return { roll, total, isCritical20: isNatural20(roll) };
      }
      const ability = item?.system?.ability ?? "int";
      if (typeof actor.rollAbilityTest === "function") {
        setPendingCraftCheck(dc, recipeName);
        const rolls = await actor.rollAbilityTest({ ability }, dialogOpts, {});
        const roll = Array.isArray(rolls) ? rolls[0] : rolls;
        const total = roll?.total ?? roll?._total ?? 0;
        if (!roll) clearPendingCraftCheck();
        return { roll, total, isCritical20: isNatural20(roll) };
      }
    } catch (_e) {
      clearPendingCraftCheck();
    }
    return { roll: null, total: 0, isCritical20: false };
  }

  const skillId = snap.checkSkillId ?? snap.skillId ?? "arc";
  if (typeof actor.rollSkill !== "function") return { roll: null, total: 0, isCritical20: false };
  setPendingCraftCheck(dc, recipeName);
  try {
    const rolls = await actor.rollSkill({ skill: skillId }, dialogOpts, {});
    const roll = Array.isArray(rolls) ? rolls[0] : rolls;
    const total = roll?.total ?? roll?._total ?? 0;
    if (!roll) clearPendingCraftCheck();
    return { roll, total, isCritical20: isNatural20(roll) };
  } catch (_e) {
    clearPendingCraftCheck();
    return { roll: null, total: 0, isCritical20: false };
  }
}
