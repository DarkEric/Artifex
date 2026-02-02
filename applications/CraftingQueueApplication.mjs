/**
 * Crafting Queue Application (ApplicationV2): list jobs, Check one/all, Cancel.
 * GM-only actions gated; players can view.
 */

import { getQueue, cancelJob, incrementJobSuccess } from "../lib/data.mjs";
import { rollRecipeCheck } from "../lib/roll.mjs";
import { postArtifexChatMessage, buildCraftProgressHtml, buildCraftCancelHtml } from "../lib/chat.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class CraftingQueueApplication extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "artifex-crafting-queue",
    classes: ["artifex"],
    tag: "div",
    window: {
      title: "Artifex.CraftingQueue",
      icon: "fas fa-list",
      resizable: true
    },
    position: {
      width: 600,
      height: 400
    }
  };

  static PARTS = {
    content: {
      template: "modules/artifex/templates/crafting-queue.html",
      scrollable: [""]
    }
  };

  get title() {
    return game.i18n.localize("Artifex.CraftingQueue");
  }

  async _prepareContext(options) {
    const base = await super._prepareContext(options);
    const queue = getQueue();
    const isGM = game.user.isGM;
    const L = (k) => game.i18n.localize(k);
    const statusOrder = { active: 0, completed: 1, cancelled: 2 };
    const jobs = queue
      .map((j) => {
        let actorName = "";
        try {
          const a = foundry.utils.fromUuidSync(j.actorUuid);
          actorName = a?.name ?? j.actorUuid;
        } catch (_e) {
          actorName = j.actorUuid;
        }
        const statusKey = "Artifex." + (j.status.charAt(0).toUpperCase() + (j.status ?? "").slice(1));
        return {
          ...j,
          actorName,
          recipeName: j.recipeSnapshot?.name ?? j.recipeId,
          statusClass: `job-status-${j.status}`,
          isActive: j.status === "active",
          statusLabel: game.i18n.localize(statusKey)
        };
      })
      .sort((a, b) => (statusOrder[a.status] ?? 3) - (statusOrder[b.status] ?? 3));
    const data = {
      jobs,
      isGM,
      L: {
        CraftingQueue: L("Artifex.CraftingQueue"),
        Recipe: L("Artifex.Recipe"),
        Crafter: L("Artifex.Crafter"),
        Progress: L("Artifex.Progress"),
        Status: L("Artifex.Status"),
        Check: L("Artifex.Check"),
        CheckAll: L("Artifex.CheckAll"),
        Cancel: L("Artifex.Cancel"),
        Active: L("Artifex.Active"),
        Cancelled: L("Artifex.Cancelled"),
        Completed: L("Artifex.Completed"),
        NoJobs: L("Artifex.NoJobs")
      }
    };
    return foundry.utils.mergeObject(base ?? {}, data);
  }

  async _onRender(context, options) {
    await super._onRender?.(context, options);
    const content = this.window?.content;
    if (!content || !game.user.isGM) return;
    const handler = this._queueClickHandler ?? (this._queueClickHandler = this._onQueueClick.bind(this));
    content.removeEventListener("click", handler);
    content.addEventListener("click", handler);
  }

  async _onQueueClick(e) {
    const action = e.target.closest?.("[data-action]")?.dataset?.action;
    if (!action) return;
    e.preventDefault();
    const target = e.target.closest("[data-action]");
    const tr = target?.closest("tr");
    const jobId = tr?.dataset?.jobId;
    if (action === "check-one" && jobId) await this._runCheck(jobId);
    else if (action === "check-all") await this._runCheckAll();
    else if (action === "cancel-job" && jobId) await this._cancelJob(jobId);
  }

  async _runCheck(jobId) {
    const queue = getQueue();
    const job = queue.find((j) => j.jobId === jobId);
    if (!job || job.status !== "active") return;
    const actor = await fromUuid(job.actorUuid);
    if (!actor) return;
    const dc = job.recipeSnapshot?.dc ?? 10;
    const { roll, total, isCritical20 } = await rollRecipeCheck(actor, job.recipeSnapshot);
    if (roll && typeof total === "number" && total >= dc) {
        const critDouble = !!game.settings.get("artifex", "critical20DoubleSuccess");
        const successCount = isCritical20 && critDouble ? 2 : 1;
        const completed = await incrementJobSuccess(jobId, successCount);
        ui.notifications?.info(game.i18n.format("Artifex.Success", { name: job.recipeSnapshot?.name }));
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
    } else if (!roll && (job.recipeSnapshot?.checkType === "skill" || !job.recipeSnapshot?.checkToolUuid)) {
      if (typeof actor.rollSkill !== "function") {
        ui.notifications?.warn(game.i18n.localize("Artifex.NoRollSkill"));
      }
    }
    await this.render({ force: true });
  }

  async _runCheckAll() {
    const queue = getQueue().filter((j) => j.status === "active");
    const byActor = new Map();
    for (const j of queue) {
      if (!byActor.has(j.actorUuid)) byActor.set(j.actorUuid, []);
      byActor.get(j.actorUuid).push(j);
    }
    for (const [, jobs] of byActor) {
      const job = jobs[0];
      await this._runCheck(job.jobId);
    }
    await this.render({ force: true });
  }

  async _cancelJob(jobId) {
    const job = getQueue().find((j) => j.jobId === jobId);
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: game.i18n.localize("Artifex.Cancel") },
      content: `<p>${game.i18n.localize("Artifex.CancelJobConfirm")}</p>`
    });
    if (confirmed) {
      await cancelJob(jobId, true);
      if (job) {
        const actor = await fromUuid(job.actorUuid);
        let resultItem = { name: job.recipeSnapshot?.name ?? job.recipeId };
        try {
          const ref = await fromUuid(job.recipeSnapshot?.resultItemUuid);
          if (ref) resultItem = { name: ref.name, img: ref.img, uuid: ref.uuid };
        } catch (_e) {}
        const cancelMsg = buildCraftCancelHtml(job.recipeSnapshot?.name ?? job.recipeId, resultItem);
        await postArtifexChatMessage(cancelMsg, { actor });
      }
      await this.render({ force: true });
    }
  }
}
