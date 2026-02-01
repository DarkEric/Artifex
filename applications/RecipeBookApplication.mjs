/**
 * Recipe Book Application (ApplicationV2): list recipes, create/edit recipe, start craft.
 * Two tabs: Recipes, Crafting Queue. GM-only actions gated.
 */

import { getRecipes, setRecipes } from "../lib/data.mjs";
import { RecipeFormDialog } from "./RecipeFormDialog.mjs";
import { StartCraftDialog } from "./StartCraftDialog.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class RecipeBookApplication extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "artifex-recipe-book",
    classes: ["artifex"],
    tag: "div",
    window: {
      title: "Artifex.RecipeBook",
      icon: "fas fa-book",
      resizable: true
    },
    position: {
      width: 520,
      height: 560
    }
  };

  static PARTS = {
    content: {
      template: "modules/artifex/templates/recipe-book.html",
      scrollable: [""]
    }
  };

  get title() {
    return game.i18n.localize("Artifex.RecipeBook");
  }

  async _prepareContext(options) {
    const base = await super._prepareContext(options);
    const recipes = getRecipes();
    const isGM = game.user.isGM;
    const L = (k) => game.i18n.localize(k);
    const recipesDisplay = [];
    for (const r of recipes) {
      let resultItem = null;
      let toolsItem = null;
      const ingredientsDisplay = [];
      if (r.resultItemUuid) {
        try {
          const doc = await fromUuid(r.resultItemUuid);
          if (doc) resultItem = { name: doc.name, img: doc.img ?? "" };
        } catch (_) {}
      }
      if (r.toolsUuid) {
        try {
          const doc = await fromUuid(r.toolsUuid);
          if (doc) toolsItem = { name: doc.name, img: doc.img ?? "" };
        } catch (_) {}
      }
      for (const ing of r.ingredients ?? []) {
        let name = ing.itemUuid;
        let img = "";
        try {
          const doc = await fromUuid(ing.itemUuid);
          if (doc) {
            name = doc.name;
            img = doc.img ?? "";
          }
        } catch (_) {}
        ingredientsDisplay.push({ name, img, quantity: ing.quantity ?? 1 });
      }
      const skillId = r.checkSkillId ?? r.skillId ?? "";
      const isTool = r.checkType === "tool" && (r.checkToolUuid || r.checkToolId);
      let skillLabel = "";
      if (isTool && r.checkToolId && CONFIG.DND5E?.tools?.[r.checkToolId]?.id) {
        try {
          const doc = await fromUuid(CONFIG.DND5E.tools[r.checkToolId].id);
          skillLabel = doc?.name ?? r.checkToolId;
        } catch (_) {}
      } else if (isTool && r.checkToolUuid) {
        try {
          const doc = await fromUuid(r.checkToolUuid);
          skillLabel = doc?.name ?? r.checkToolUuid;
        } catch (_) {}
      } else {
        skillLabel = CONFIG.DND5E?.skills?.[skillId]
          ? game.i18n.localize(CONFIG.DND5E.skills[skillId].label ?? skillId)
          : skillId ?? "";
      }
      recipesDisplay.push({
        ...r,
        resultItem,
        toolsItem,
        ingredientsDisplay,
        skillLabel,
        dc: r.dc ?? 0,
        requiredSuccesses: r.requiredSuccesses ?? 1
      });
    }
    return foundry.utils.mergeObject(base ?? {}, {
      recipes: recipesDisplay,
      isGM,
      L: {
        RecipeBook: L("Artifex.RecipeBook"),
        Recipes: L("Artifex.Recipes"),
        CraftingQueue: L("Artifex.CraftingQueue"),
        CreateRecipe: L("Artifex.CreateRecipe"),
        Edit: L("Artifex.Edit"),
        Delete: L("Artifex.Delete"),
        CreateItem: L("Artifex.CreateItem"),
        NoRecipes: L("Artifex.NoRecipes"),
        QueueInRecipeBook: L("Artifex.QueueInRecipeBook"),
        OpenCraftingQueue: L("Artifex.OpenCraftingQueue"),
        Ingredients: L("Artifex.Ingredients"),
        Tools: L("Artifex.Tools"),
        Skill: L("Artifex.Skill"),
        SkillOrTool: L("Artifex.SkillOrTool"),
        DC: L("Artifex.DC"),
        RequiredSuccesses: L("Artifex.RequiredSuccesses")
      },
      skills: CONFIG.DND5E?.skills
        ? Object.entries(CONFIG.DND5E.skills).map(([id, cfg]) => ({
            id,
            label: game.i18n.localize(cfg.label ?? id)
          }))
        : []
    });
  }

  async _onRender(context, options) {
    await super._onRender?.(context, options);
    const content = this.window?.content;
    if (!content) return;
    content.addEventListener("click", async (e) => {
      const action = e.target.closest?.("[data-action]")?.dataset?.action;
      if (!action) return;
      e.preventDefault();
      const target = e.target.closest("[data-action]");
      if (action === "create-recipe") await this._onCreateRecipe(e, target);
      else if (action === "edit-recipe") await this._onEditRecipe(e, target);
      else if (action === "delete-recipe") await this._onDeleteRecipe(e, target);
      else if (action === "create-item") this._onStartCraft(e, target);
      else if (action === "open-queue") this._onOpenQueue(e, target);
    });
  }

  async _onCreateRecipe(event, target) {
    const dialog = new RecipeFormDialog({ recipe: null });
    const recipe = await dialog.awaitSelection();
    if (recipe) {
      const list = getRecipes();
      list.push(recipe);
      await setRecipes(list);
      await this.render(true);
    }
  }

  async _onEditRecipe(event, target) {
    const li = target?.closest("li");
    const id = li?.dataset?.recipeId;
    if (!id) return;
    const list = getRecipes();
    const recipe = list.find((r) => r.id === id);
    if (!recipe) return;
    const dialog = new RecipeFormDialog({ recipe: foundry.utils.duplicate(recipe) });
    const updated = await dialog.awaitSelection();
    if (updated) {
      const idx = list.findIndex((r) => r.id === id);
      list[idx] = updated;
      await setRecipes(list);
      await this.render(true);
    }
  }

  async _onDeleteRecipe(event, target) {
    const li = target?.closest("li");
    const id = li?.dataset?.recipeId;
    if (!id) return;
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: game.i18n.localize("Artifex.DeleteRecipe") },
      content: `<p>${game.i18n.localize("Artifex.DeleteRecipeConfirm")}</p>`
    });
    if (confirmed) {
      await setRecipes(getRecipes().filter((r) => r.id !== id));
      await this.render({ force: true });
    }
  }

  _onStartCraft(event, target) {
    const li = target?.closest("li");
    const id = li?.dataset?.recipeId ?? null;
    const recipe = id ? getRecipes().find((r) => r.id === id) : null;
    const dialog = new StartCraftDialog({ recipe });
    dialog.render(true);
  }

  _onOpenQueue(event, target) {
    game.artifex?.openCraftingQueue?.();
  }
}
