import { ConvexError, v } from "convex/values";
import { internalQuery, mutation, query } from "./_generated/server";
import {
  convexAuthUserId,
  memberForConvexUser,
  requirePortalAdmin,
} from "./requirePortalAdmin";

function normalizeIts(raw: string): string {
  return String(raw ?? "").replace(/\D/g, "");
}

/** Used by actions, which cannot read the member row themselves. */
export const assertCurrent = internalQuery({
  args: {},
  handler: async (ctx) => {
    await requirePortalAdmin(ctx);
    return null;
  },
});

/** True when the signed-in member's roster row has `is_portal_admin`. */
export const amI = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    const userId = convexAuthUserId(identity?.subject);
    if (!userId) return false;
    const member = await memberForConvexUser(ctx, userId);
    return member?.is_portal_admin === true;
  },
});

/** Roster rows flagged as portal admins. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    await requirePortalAdmin(ctx);
    const rows = await ctx.db.query("members").collect();
    return rows
      .filter((row) => row.is_portal_admin === true)
      .map((row) => ({
        its_number: row.its_number,
        name: row.name,
        email: row.email,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** Flag a roster member as a portal admin. Clearing the flag is a database edit. */
export const add = mutation({
  args: { its_number: v.string() },
  handler: async (ctx, args) => {
    await requirePortalAdmin(ctx);
    const itsNumber = normalizeIts(args.its_number);
    if (!itsNumber) throw new ConvexError("Enter an ITS number.");

    const member = await ctx.db
      .query("members")
      .withIndex("by_its_number", (q) => q.eq("its_number", itsNumber))
      .unique();
    if (!member) throw new ConvexError("That ITS is not on the roster.");
    if (member.is_portal_admin) return null;

    await ctx.db.patch(member._id, { is_portal_admin: true });
    return null;
  },
});
