/**
 * Dialog for creating or editing a recipe (ApplicationV2).
 * Drop zones for result item, tools, and ingredients (like character sheet).
 */

import { generateId } from "../lib/data.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class RecipeFormDialog extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "artifex-recipe-form",
    classes: ["artifex"],
    tag: "div",
    window: {
      title: "Artifex.CreateRecipe",
      icon: "fas fa-scroll",
      resizable: true
    },
    position: {
      width: 420,
      height: "auto"
    }
  };

  static PARTS = {
    content: {
      template: "modules/artifex/templates/recipe-form.html",
      scrollable: [""]
    }
  };

  constructor(options = {}) {
    super(options);
    const recipe = options.recipe ?? null;
    this.recipeData = recipe ? foundry.utils.duplicate(recipe) : null;
    if (!this.recipeData) this.recipeData = { ingredients: [] };
    if (!Array.isArray(this.recipeData.ingredients)) this.recipeData.ingredients = [];
    this.resolved = null;
    this._promiseResolve = null;
  }

  get title() {
    return this.recipeData?.id
      ? game.i18n.localize("Artifex.EditRecipe")
      : game.i18n.localize("Artifex.CreateRecipe");
  }

  async _prepareContext(options) {
    const base = await super._prepareContext(options);
    const r = this.recipeData;
    const L = (k) => game.i18n.localize(k);
    const checkType = r?.checkType ?? (r?.checkToolUuid || r?.checkToolId ? "tool" : "skill");
    const checkSkillId = r?.checkSkillId ?? r?.skillId ?? "arc";
    const checkToolUuid = r?.checkToolUuid ?? "";
    const checkToolId = r?.checkToolId ?? "";
    const currentValue =
      checkType === "tool" && checkToolUuid
        ? `tool:${checkToolUuid}`
        : checkType === "tool" && checkToolId
          ? `toolConfig:${checkToolId}`
          : `skill:${checkSkillId}`;

    const checkOptions = [];
    if (CONFIG.DND5E?.skills) {
      for (const [id, cfg] of Object.entries(CONFIG.DND5E.skills)) {
        checkOptions.push({
          value: `skill:${id}`,
          label: game.i18n.localize(cfg.label ?? id),
          selected: currentValue === `skill:${id}`
        });
      }
    }
    if (CONFIG.DND5E?.tools && typeof CONFIG.DND5E.tools === "object") {
      const toolIds = Object.keys(CONFIG.DND5E.tools);
      const toolUuids = toolIds.map((k) => CONFIG.DND5E.tools[k]?.id).filter(Boolean);
      const toolDocs = await Promise.all(toolUuids.map((u) => fromUuid(u).catch(() => null)));
      for (let i = 0; i < toolIds.length; i++) {
        const id = toolIds[i];
        const doc = toolDocs[i];
        const label = doc?.name ?? CONFIG.DND5E.tools[id]?.label ?? id;
        checkOptions.push({
          value: `toolConfig:${id}`,
          label: typeof label === "string" && label.startsWith("DND5E.") ? game.i18n.localize(label) : label,
          selected: currentValue === `toolConfig:${id}`
        });
      }
    }
    const toolItems = (game.items?.contents ?? []).filter((i) => i.type === "tool");
    for (const item of toolItems) {
      const value = `tool:${item.uuid}`;
      checkOptions.push({
        value,
        label: item.name ?? item.uuid,
        selected: currentValue === value
      });
    }
    checkOptions.sort((a, b) => (a.label ?? "").localeCompare(b.label ?? "", game.i18n.lang ?? "en"));

    let resultItem = null;
    let toolsItem = null;
    const ingredientsList = [];

    if (r?.resultItemUuid) {
      try {
        const doc = await fromUuid(r.resultItemUuid);
        if (doc) resultItem = { name: doc.name, img: doc.img ?? "" };
      } catch (_) {}
    }
    if (r?.toolsUuid) {
      try {
        const doc = await fromUuid(r.toolsUuid);
        if (doc) toolsItem = { name: doc.name, img: doc.img ?? "" };
      } catch (_) {}
    }
    for (const ing of r?.ingredients ?? []) {
      let name = ing.itemUuid;
      let img = "";
      try {
        const doc = await fromUuid(ing.itemUuid);
        if (doc) {
          name = doc.name;
          img = doc.img ?? "";
        }
      } catch (_) {}
      ingredientsList.push({ itemUuid: ing.itemUuid, quantity: ing.quantity ?? 1, name, img });
    }

    const data = {
      resultItemUuid: r?.resultItemUuid ?? "",
      toolsUuid: r?.toolsUuid ?? "",
      resultItem,
      toolsItem,
      ingredientsList,
      checkOptions,
      dc: r?.dc ?? 10,
      requiredSuccesses: r?.requiredSuccesses ?? 3,
      L: {
        ResultItem: L("Artifex.ResultItem"),
        Ingredients: L("Artifex.Ingredients"),
        Tools: L("Artifex.Tools"),
        SkillOrTool: L("Artifex.SkillOrTool"),
        DC: L("Artifex.DC"),
        RequiredSuccesses: L("Artifex.RequiredSuccesses"),
        Save: L("Artifex.Save"),
        Cancel: L("Cancel"),
        DropResultItem: L("Artifex.DropResultItem"),
        DropTools: L("Artifex.DropTools"),
        AddIngredient: L("Artifex.AddIngredient"),
        DropIngredient: L("Artifex.DropIngredient"),
        Clear: L("Artifex.Clear"),
        Remove: L("Artifex.Remove"),
        Quantity: L("Artifex.Quantity")
      }
    };
    return foundry.utils.mergeObject(base ?? {}, data);
  }

  async _onRender(context, options) {
    await super._onRender?.(context, options);
    const content = this.window?.content;
    if (!content) return;

    const form = content.querySelector("form");
    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        this._onSubmit(e.target);
      });
    }

    content.addEventListener("click", (e) => {
      if (e.target.closest?.("button[data-action=cancel]")) {
        e.preventDefault();
        this._resolve(null);
      } else if (e.target.closest?.("[data-clear=result]")) {
        e.preventDefault();
        this.recipeData.resultItemUuid = "";
        this.render();
      } else if (e.target.closest?.("[data-clear=tools]")) {
        e.preventDefault();
        this.recipeData.toolsUuid = "";
        this.render();
      } else if (e.target.closest?.("[data-remove-ingredient]")) {
        const btn = e.target.closest("[data-remove-ingredient]");
        const idx = parseInt(btn?.dataset?.removeIngredient, 10);
        if (!Number.isNaN(idx)) {
          this.recipeData.ingredients.splice(idx, 1);
          this.render();
        }
      }
    });

    content.addEventListener("change", (e) => {
      const qty = e.target.closest?.(".artifex-ingredient-qty");
      if (qty) {
        const li = qty.closest("li.artifex-ingredient");
        const idx = parseInt(li?.dataset?.index, 10);
        const value = parseInt(qty.value, 10) || 1;
        if (!Number.isNaN(idx) && this.recipeData.ingredients[idx]) {
          this.recipeData.ingredients[idx].quantity = Math.max(1, value);
        }
      }
    });

    this._bindDragDrop(content);
  }

  _bindDragDrop(root) {
    const slots = root.querySelectorAll?.(".artifex-drop-slot") ?? [];
    for (const slot of slots) {
      slot.addEventListener("dragover", (e) => {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "move";
        slot.classList.add("artifex-drop-over");
      });
      slot.addEventListener("dragleave", () => slot.classList.remove("artifex-drop-over"));
      slot.addEventListener("drop", (e) => {
        e.preventDefault();
        e.stopPropagation();
        slot.classList.remove("artifex-drop-over");
        const data = this._getDragData(e);
        if (!data?.uuid) return;
        const drop = slot.dataset.drop;
        if (drop === "result") {
          this.recipeData.resultItemUuid = data.uuid;
          this.render();
        } else if (drop === "tools") {
          this.recipeData.toolsUuid = data.uuid;
          this.render();
        } else if (drop === "ingredient") {
          const existing = this.recipeData.ingredients.find((i) => i.itemUuid === data.uuid);
          if (existing) existing.quantity += 1;
          else this.recipeData.ingredients.push({ itemUuid: data.uuid, quantity: 1 });
          this.render();
        }
      });
    }
  }

  _getDragData(event) {
    try {
      const raw = event.dataTransfer?.getData("text/plain") || event.dataTransfer?.getData("application/json");
      if (!raw) return null;
      const data = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (data.type === "Item" && data.uuid) return { uuid: data.uuid };
      if (data.uuid) return { uuid: data.uuid };
      return null;
    } catch (_) {
      return null;
    }
  }

  async _onSubmit(formOrButton) {
    const form = formOrButton?.tagName === "FORM" ? formOrButton : formOrButton?.closest?.("form");
    if (!form || !(form instanceof HTMLFormElement)) return;

    const ingredients = [];
    const list = form.querySelectorAll("input[name^='ingredientUuid-']");
    for (const input of list) {
      const uuid = input.value?.trim();
      if (!uuid) continue;
      const idx = input.name.replace("ingredientUuid-", "");
      const qtyInput = form.querySelector(`input[name="ingredientQty-${idx}"]`);
      const quantity = parseInt(qtyInput?.value, 10) || 1;
      ingredients.push({ itemUuid: uuid, quantity: Math.max(1, quantity) });
    }

    let name = "Unnamed";
    if (this.recipeData.resultItemUuid) {
      try {
        const doc = await fromUuid(this.recipeData.resultItemUuid);
        if (doc?.name) name = doc.name;
      } catch (_) {}
    }
    this._finishSubmit(ingredients, name, form);
  }

  _finishSubmit(ingredients, defaultName, form) {
    const checkValue = form.querySelector("[name=checkValue]")?.value ?? "skill:arc";
    const isToolConfig = checkValue.startsWith("toolConfig:");
    const isToolUuid = checkValue.startsWith("tool:") && !checkValue.startsWith("toolConfig:");
    const isTool = isToolConfig || isToolUuid;
    const checkType = isTool ? "tool" : "skill";
    const checkToolId = isToolConfig ? checkValue.slice(10).trim() : undefined;
    const checkToolUuid = isToolUuid ? checkValue.slice(5).trim() : undefined;
    const checkSkillId = !isTool ? (checkValue.slice(7) || "arc") : undefined;
    const skillId = !isTool ? (checkValue.slice(7) || "arc") : undefined;

    this.resolved = {
      id: this.recipeData?.id ?? generateId(),
      name: defaultName,
      resultItemUuid: (form.querySelector("[name=resultItemUuid]")?.value?.trim() ?? this.recipeData?.resultItemUuid ?? ""),
      ingredients,
      toolsUuid: (form.querySelector("[name=toolsUuid]")?.value?.trim() || this.recipeData?.toolsUuid || undefined),
      checkType,
      checkSkillId,
      checkToolId,
      checkToolUuid,
      skillId,
      dc: parseInt(form.querySelector("[name=dc]")?.value, 10) || 10,
      requiredSuccesses: parseInt(form.querySelector("[name=requiredSuccesses]")?.value, 10) || 1
    };
    this._resolve(this.resolved);
  }

  _resolve(value) {
    if (this._promiseResolve) this._promiseResolve(value);
    this.close();
  }

  async awaitSelection() {
    return new Promise((resolve) => {
      this._promiseResolve = resolve;
      this.render(true);
    });
  }
}
