/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as announcements from "../announcements.js";
import type * as auth from "../auth.js";
import type * as crons from "../crons.js";
import type * as email from "../email.js";
import type * as http from "../http.js";
import type * as hub from "../hub.js";
import type * as hubAccess from "../hubAccess.js";
import type * as hubCollections from "../hubCollections.js";
import type * as jamaatTransfers from "../jamaatTransfers.js";
import type * as memberSignIn from "../memberSignIn.js";
import type * as memberSignInAction from "../memberSignInAction.js";
import type * as members from "../members.js";
import type * as membersAdmin from "../membersAdmin.js";
import type * as portalAdmin from "../portalAdmin.js";
import type * as publicAnnouncements from "../publicAnnouncements.js";
import type * as publicHubCollections from "../publicHubCollections.js";
import type * as publicSurveys from "../publicSurveys.js";
import type * as push from "../push.js";
import type * as pushRelay from "../pushRelay.js";
import type * as pushSend from "../pushSend.js";
import type * as requireIdentity from "../requireIdentity.js";
import type * as requirePortalAdmin from "../requirePortalAdmin.js";
import type * as seed from "../seed.js";
import type * as surveyRosterBridge from "../surveyRosterBridge.js";
import type * as surveys from "../surveys.js";
import type * as zelleConfig from "../zelleConfig.js";
import type * as zellePayments from "../zellePayments.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  announcements: typeof announcements;
  auth: typeof auth;
  crons: typeof crons;
  email: typeof email;
  http: typeof http;
  hub: typeof hub;
  hubAccess: typeof hubAccess;
  hubCollections: typeof hubCollections;
  jamaatTransfers: typeof jamaatTransfers;
  memberSignIn: typeof memberSignIn;
  memberSignInAction: typeof memberSignInAction;
  members: typeof members;
  membersAdmin: typeof membersAdmin;
  portalAdmin: typeof portalAdmin;
  publicAnnouncements: typeof publicAnnouncements;
  publicHubCollections: typeof publicHubCollections;
  publicSurveys: typeof publicSurveys;
  push: typeof push;
  pushRelay: typeof pushRelay;
  pushSend: typeof pushSend;
  requireIdentity: typeof requireIdentity;
  requirePortalAdmin: typeof requirePortalAdmin;
  seed: typeof seed;
  surveyRosterBridge: typeof surveyRosterBridge;
  surveys: typeof surveys;
  zelleConfig: typeof zelleConfig;
  zellePayments: typeof zellePayments;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
