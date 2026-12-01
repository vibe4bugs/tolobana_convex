import { mutationGeneric as mutation, queryGeneric as query } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { clip } from "./push";
import { requirePortalAdmin } from "./requirePortalAdmin";
import { normalizeEmail } from "./email";
import { questionType } from "./schema";

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const listSurveys = query({
  handler: async (ctx) => {
    await requirePortalAdmin(ctx);
    const forms = await ctx.db.query("forms").collect();
    forms.sort((a, b) => b._creationTime - a._creationTime);
    const active = forms.filter((f) => !f.archived);
    const out = [];
    for (const f of active) {
      const subs = await ctx.db
        .query("submissions")
        .withIndex("by_form", (q) => q.eq("form_id", f._id))
        .collect();
      out.push({
        ...f,
        responseCount: subs.length,
      });
    }
    return out;
  },
});

export const getSurvey = query({
  args: { formId: v.id("forms") },
  handler: async (ctx, { formId }) => {
    await requirePortalAdmin(ctx);
    const form = await ctx.db.get(formId);
    if (!form || form.archived) return null;
    const questions = await ctx.db
      .query("questions")
      .withIndex("by_form", (q) => q.eq("form_id", formId))
      .collect();
    questions.sort((a, b) => a.order - b.order);
    const subs = await ctx.db
      .query("submissions")
      .withIndex("by_form", (q) => q.eq("form_id", formId))
      .collect();
    return { form, questions, responseCount: subs.length };
  },
});

const questionInput = v.object({
  label: v.string(),
  help_text: v.optional(v.string()),
  required: v.boolean(),
  type: questionType,
  options: v.optional(v.array(v.string())),
});

export const createSurvey = mutation({
  args: {
    title: v.string(),
    description: v.optional(v.string()),
    slug: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await requirePortalAdmin(ctx);
    const now = Date.now();
    let slug =
      args.slug?.trim() ? normalizeSlug(args.slug) : normalizeSlug(args.title);
    if (!slug) slug = `survey-${now}`;
    if (!slugRegex.test(slug)) {
      throw new Error(
        "Slug must be lowercase letters, numbers, and hyphens only."
      );
    }
    const existing = await ctx.db
      .query("forms")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .first();
    if (existing) {
      throw new Error("A survey with this slug already exists.");
    }
    const id = await ctx.db.insert("forms", {
      title: args.title.trim() || "Untitled survey",
      description: args.description?.trim(),
      slug,
      is_live: false,
      created_at: now,
      updated_at: now,
      created_by: identity.subject,
    });
    return id;
  },
});

export const updateSurveyMeta = mutation({
  args: {
    formId: v.id("forms"),
    title: v.string(),
    description: v.optional(v.string()),
    slug: v.string(),
  },
  handler: async (ctx, { formId, title, description, slug }) => {
    await requirePortalAdmin(ctx);
    const form = await ctx.db.get(formId);
    if (!form || form.archived) throw new Error("Not found");
    const normalized = normalizeSlug(slug);
    if (!normalized || !slugRegex.test(normalized)) {
      throw new Error(
        "Slug must be lowercase letters, numbers, and hyphens only."
      );
    }
    if (normalized !== form.slug) {
      const existing = await ctx.db
        .query("forms")
        .withIndex("by_slug", (q) => q.eq("slug", normalized))
        .first();
      if (existing && existing._id !== formId) {
        throw new Error("That slug is already in use.");
      }
    }
    await ctx.db.patch(formId, {
      title: title.trim() || "Untitled survey",
      description: description?.trim(),
      slug: normalized,
      updated_at: Date.now(),
    });
  },
});

export const setSurveyLive = mutation({
  args: {
    formId: v.id("forms"),
    is_live: v.boolean(),
  },
  handler: async (ctx, { formId, is_live }) => {
    await requirePortalAdmin(ctx);
    const form = await ctx.db.get(formId);
    if (!form || form.archived) throw new ConvexError("Survey not found.");

    if (is_live) {
      const qs = await ctx.db
        .query("questions")
        .withIndex("by_form", (q) => q.eq("form_id", formId))
        .collect();
      if (qs.length < 1) {
        throw new ConvexError(
          "Add at least one question before this survey can go live."
        );
      }
    }

    await ctx.db.patch(formId, {
      is_live,
      updated_at: Date.now(),
    });

    if (is_live && !form.is_live) {
      await ctx.scheduler.runAfter(0, internal.pushRelay.broadcast, {
        title: clip(form.title, 80) || "Survey",
        body: clip(form.description?.trim() || "A new survey is ready."),
        url: `/surveys/${form.slug}`,
      });
    }
  },
});

export const saveSurveyQuestions = mutation({
  args: {
    formId: v.id("forms"),
    questions: v.array(questionInput),
  },
  handler: async (ctx, { formId, questions }) => {
    await requirePortalAdmin(ctx);
    const form = await ctx.db.get(formId);
    if (!form || form.archived) throw new Error("Not found");

    const existing = await ctx.db
      .query("questions")
      .withIndex("by_form", (q) => q.eq("form_id", formId))
      .collect();
    for (const q of existing) {
      await ctx.db.delete(q._id);
    }

    const emailQs = questions.filter((q) => q.type === "email");
    if (emailQs.length > 1) {
      throw new Error("Only one Email question is allowed per survey.");
    }

    let order = 0;
    for (const q of questions) {
      const needsOptions =
        q.type === "single_choice" ||
        q.type === "multiple_choice" ||
        q.type === "dropdown";
      if (needsOptions && (!q.options || q.options.length === 0)) {
        throw new Error(`Question "${q.label}" needs at least one option.`);
      }
      await ctx.db.insert("questions", {
        form_id: formId,
        order: order++,
        type: q.type,
        label: q.label.trim(),
        help_text: q.help_text?.trim(),
        required: q.required,
        options: needsOptions ? q.options : undefined,
      });
    }
    await ctx.db.patch(formId, { updated_at: Date.now() });
  },
});

export const archiveSurvey = mutation({
  args: { formId: v.id("forms") },
  handler: async (ctx, { formId }) => {
    await requirePortalAdmin(ctx);
    const form = await ctx.db.get(formId);
    if (!form) throw new Error("Not found");
    await ctx.db.patch(formId, {
      archived: true,
      is_live: false,
      updated_at: Date.now(),
    });
  },
});

export const listSubmissionsForSurvey = query({
  args: { formId: v.id("forms") },
  handler: async (ctx, { formId }) => {
    await requirePortalAdmin(ctx);
    const form = await ctx.db.get(formId);
    if (!form || form.archived) return null;

    const questions = await ctx.db
      .query("questions")
      .withIndex("by_form", (q) => q.eq("form_id", formId))
      .collect();
    questions.sort((a, b) => a.order - b.order);

    const submissions = await ctx.db
      .query("submissions")
      .withIndex("by_form", (q) => q.eq("form_id", formId))
      .collect();
    submissions.sort((a, b) => b.submitted_at - a.submitted_at);

    const membersList = await ctx.db.query("members").collect();
    const memberByEmailLc = new Map<
      string,
      { its_number: string; name: string }
    >();
    for (const m of membersList) {
      if (!m.email?.trim()) continue;
      const key = normalizeEmail(m.email);
      if (!memberByEmailLc.has(key)) {
        memberByEmailLc.set(key, {
          its_number: m.its_number,
          name: m.name,
        });
      }
    }

    const rows = [];
    for (const sub of submissions) {
      const answers = await ctx.db
        .query("answers")
        .withIndex("by_submission", (q) => q.eq("submission_id", sub._id))
        .collect();
      const byQ: Record<string, string> = {};
      for (const a of answers) {
        byQ[a.question_id] = a.value;
      }
      const emailKey = sub.respondent_email?.trim()
        ? normalizeEmail(sub.respondent_email)
        : null;
      const respondentMember = emailKey
        ? (memberByEmailLc.get(emailKey) ?? null)
        : null;
      rows.push({
        submission: sub,
        answersByQuestionId: byQ,
        respondentMember,
      });
    }

    return { form, questions, rows };
  },
});

// ---------------------------------------------------------------------------
// Member portal (no Clerk): same module path `api.surveys.*` as member app.
// ---------------------------------------------------------------------------

/** List live, non-archived forms for the member portal. */
export const listLive = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db
      .query("forms")
      .filter((q) =>
        q.and(q.eq(q.field("is_live"), true), q.neq(q.field("archived"), true)),
      )
      .collect();
  },
});

/** Published survey by slug for authenticated members. */
export const getBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const form = await ctx.db
      .query("forms")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .unique();

    if (!form || !form.is_live || form.archived) {
      return null;
    }

    return form;
  },
});

export const getQuestions = query({
  args: { formId: v.id("forms") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("questions")
      .withIndex("by_form", (q) => q.eq("form_id", args.formId))
      .collect()
      .then((qs) => qs.sort((a, b) => a.order - b.order));
  },
});

/** Member survey submit; dedupes by respondent_email when provided. */
export const submit = mutation({
  args: {
    formId: v.id("forms"),
    respondent_email: v.optional(v.string()),
    answers: v.array(
      v.object({
        question_id: v.id("questions"),
        value: v.string(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const form = await ctx.db.get(args.formId);
    if (!form || !form.is_live || form.archived) {
      throw new Error("This survey is no longer accepting responses.");
    }

    const respondentEmail = args.respondent_email?.trim()
      ? normalizeEmail(args.respondent_email)
      : undefined;

    if (respondentEmail) {
      const subsForForm = await ctx.db
        .query("submissions")
        .withIndex("by_form", (q) => q.eq("form_id", args.formId))
        .collect();
      const duplicate = subsForForm.some(
        (s) =>
          s.respondent_email &&
          normalizeEmail(s.respondent_email) === respondentEmail,
      );
      if (duplicate) {
        throw new Error("You have already submitted this survey.");
      }
    }

    for (const a of args.answers) {
      const q = await ctx.db.get(a.question_id);
      if (!q || q.form_id !== args.formId) {
        throw new Error("Invalid survey answers (question does not belong to this form).");
      }
    }

    const submissionId = await ctx.db.insert("submissions", {
      form_id: args.formId,
      submitted_at: Date.now(),
      ...(respondentEmail !== undefined ? { respondent_email: respondentEmail } : {}),
    });

    for (const answer of args.answers) {
      await ctx.db.insert("answers", {
        submission_id: submissionId,
        question_id: answer.question_id,
        value: answer.value,
      });
    }

    return submissionId;
  },
});

export const getOwnSubmission = query({
  args: { formId: v.id("forms"), email: v.string() },
  handler: async (ctx, args) => {
    const emailKey = normalizeEmail(args.email);
    const subs = await ctx.db
      .query("submissions")
      .withIndex("by_form", (q) => q.eq("form_id", args.formId))
      .collect();
    return (
      subs.find(
        (s) =>
          s.respondent_email &&
          normalizeEmail(s.respondent_email) === emailKey,
      ) ?? null
    );
  },
});
