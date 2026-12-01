import type { GenericMutationCtx, GenericQueryCtx } from "convex/server";
import { ConvexError } from "convex/values";
import type { DataModel, Id } from "./_generated/dataModel";

type DbCtx = GenericQueryCtx<DataModel> | GenericMutationCtx<DataModel>;

export type PortalActor = {
  /** Stored on created_by / verified_by. An ITS for member admins, a Clerk id for the old admin app. */
  subject: string;
};

/**
 * Convex Auth subjects are `${userId}|${sessionId}`.
 * A Clerk subject has no session half, and still works until that app is retired.
 */
export function convexAuthUserId(subject: string | undefined): Id<"users"> | null {
  if (!subject) return null;
  const [userId, sessionId] = subject.split("|");
  if (!userId || !sessionId) return null;
  return userId as Id<"users">;
}

/**
 * Admin actions accept either:
 * - a member signed in with an email code, whose roster row has `is_portal_admin`
 * - a Clerk session, so the current admin site keeps working until it is retired
 *
 * A member who is not flagged is rejected. Being signed in is not enough.
 */
export async function memberForConvexUser(ctx: DbCtx, userId: Id<"users">) {
  let accounts;
  try {
    accounts = await ctx.db
      .query("authAccounts")
      .withIndex("userIdAndProvider", (q) => q.eq("userId", userId))
      .collect();
  } catch {
    return null;
  }
  const account = accounts.find((row) => row.provider === "its");
  if (!account) return null;
  return await ctx.db
    .query("members")
    .withIndex("by_its_number", (q) => q.eq("its_number", account.providerAccountId))
    .unique();
}

export async function requirePortalAdmin(ctx: DbCtx): Promise<PortalActor> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new ConvexError("Unauthorized");
  }

  const userId = convexAuthUserId(identity.subject);
  if (!userId) {
    return { subject: identity.subject };
  }

  const member = await memberForConvexUser(ctx, userId);
  if (!member?.is_portal_admin) {
    throw new ConvexError("Only an admin can do this.");
  }
  return { subject: member.its_number };
}
