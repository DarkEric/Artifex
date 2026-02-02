/**
 * World settings: recipes, crafting queue, and module options.
 *
 * If world Boolean "autoRollChecks" does not save:
 * 1. Ensure you are the GM (only GM can change world settings; restricted: true hides it from players).
 * 2. After toggling, click another setting or "Save" if the dialog has one before closing.
 * 3. Try closing Game Settings and reopening to see if the value persisted.
 * 4. In browser console: game.settings.get("artifex", "autoRollChecks") then game.settings.set("artifex", "autoRollChecks", true) and check again.
 * 5. If still broken, use String + choices (e.g. "0"/"1") as a fallback for world scope.
 */

export const ArtifexSettings = {
  register() {
    game.settings.register("artifex", "recipes", {
      name: "Artifex.Recipes",
      hint: "Artifex.RecipesHint",
      scope: "world",
      type: Object,
      default: { list: [] },
      config: false
    });
    game.settings.register("artifex", "craftingQueue", {
      name: "Artifex.CraftingQueue",
      hint: "Artifex.CraftingQueueHint",
      scope: "world",
      type: Object,
      default: { list: [] },
      config: false
    });
    game.settings.register("artifex", "autoRollChecks", {
      name: "Artifex.SettingAutoRollChecks",
      hint: "Artifex.SettingAutoRollChecksHint",
      scope: "world",
      type: Boolean,
      default: false,
      config: true,
      restricted: true
    });
    game.settings.register("artifex", "critical20DoubleSuccess", {
      name: "Artifex.SettingCritical20DoubleSuccess",
      hint: "Artifex.SettingCritical20DoubleSuccessHint",
      scope: "world",
      type: Boolean,
      default: false,
      config: true,
      restricted: true
    });
  }
};
