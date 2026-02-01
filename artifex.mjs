/**
 * Artifex - Crafting module for Foundry VTT v13 + dnd5e
 * Recipe book, crafting queue, skill checks, long rest cycle.
 */

import { ArtifexSettings } from "./lib/settings.mjs";
import { RecipeBookApplication } from "./applications/RecipeBookApplication.mjs";
import { CraftingQueueApplication } from "./applications/CraftingQueueApplication.mjs";
import { onLongRest, createRestCraftMessage } from "./lib/longRest.mjs";
import { registerChatMessageHandler } from "./lib/chatHandler.mjs";

const MODULE_ID = "artifex";

Hooks.once("init", () => {
  if (game.system?.id !== "dnd5e") return;
  ArtifexSettings.register();
  const paths = [
    "modules/artifex/templates/recipe-book.html",
    "modules/artifex/templates/recipe-form.html",
    "modules/artifex/templates/crafting-queue.html"
  ];
  foundry.applications?.handlebars?.loadTemplates?.(paths);

  // Register early so the button is added on first controls build (before ready)
  Hooks.on("getSceneControlButtons", (controls) => {
    if (!controls) return;
    const title = typeof game?.i18n?.localize === "function" ? game.i18n.localize("Artifex.RecipeBook") : "Recipe Book";
    const recipebookTool = {
      name: "recipebook",
      title,
      icon: "fas fa-book",
      visible: true,
      onChange: () => openRecipeBook(),
    };
    if (Array.isArray(controls)) {
      const target = controls.find((c) => c?.name === "notes") ?? controls.find((c) => c?.name === "tokens");
      if (target && typeof target.tools === "object") {
        target.tools.recipebook = recipebookTool;
      } else if (controls.length > 0) {
        controls.push({
          name: "artifex-recipebook",
          title,
          icon: "fas fa-book",
          visible: true,
          tools: { open: { ...recipebookTool, name: "open" } },
          activeTool: "open",
        });
      }
    } else if (typeof controls === "object" && !Array.isArray(controls)) {
      const target = controls.notes ?? controls.tokens;
      if (target && typeof target.tools === "object") {
        target.tools.recipebook = recipebookTool;
      } else {
        controls["artifex-recipebook"] = {
          name: "artifex-recipebook",
          title,
          icon: "fas fa-book",
          visible: true,
          tools: { open: { ...recipebookTool, name: "open" } },
          activeTool: "open",
        };
      }
    }
  });
});

Hooks.once("ready", () => {
  if (game.system?.id !== "dnd5e") return;
  registerChatMessageHandler();
  Hooks.on("dnd5e.longRest", onLongRest);
  game.artifex = game.artifex || {};
  game.artifex.openRecipeBook = openRecipeBook;
  game.artifex.openCraftingQueue = openCraftingQueue;

  // Force scene controls to re-render so the button appears after reload
  if (ui.controls?.render) ui.controls.render(true);
});

Hooks.once("canvasReady", () => {
  if (game.system?.id !== "dnd5e") return;
  if (ui.controls?.render) ui.controls.render(true);
});

let _lastRecipeBookOpen = 0;
const _recipeBookDebounceMs = 400;

/**
 * Open the Recipe Book (and Crafting Queue). Available to all; GM-only actions gated inside.
 */
export function openRecipeBook() {
  if (game.system?.id !== "dnd5e") return;
  const now = Date.now();
  if (now - _lastRecipeBookOpen < _recipeBookDebounceMs) return;
  _lastRecipeBookOpen = now;
  new RecipeBookApplication().render(true);
  // Reset scene control so the recipebook tool is not left "active" (orange) and stays clickable
  const controls = ui.controls;
  const controlName = controls?.control?.name;
  const toolName = controls?.tool?.name;
  if (toolName === "recipebook" && controlName) {
    setTimeout(() => {
      try {
        if (typeof controls.render === "function") {
          controls.render(true, { control: controlName, tool: "select" });
        } else if (typeof controls.initialize === "function") {
          controls.initialize({ control: controlName, tool: "select" });
        }
      } catch (_) {}
    }, 100);
  }
}

/**
 * Open only the Crafting Queue.
 */
export function openCraftingQueue() {
  if (game.system?.id !== "dnd5e") return;
  new CraftingQueueApplication().render(true);
}

// game.artifex assigned in "ready" hook
