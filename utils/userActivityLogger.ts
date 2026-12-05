import { Request } from "express";
import User from "../models/User";
import UserActivityLog, { ActivityCategory } from "../models/UserActivityLog";

interface LogUserActivityParams {
  userId?: string;
  username?: string;
  email?: string;
  category: ActivityCategory;
  action: string;
  targetType?: string;
  targetId?: string;
  summary: string;
  metadata?: Record<string, any>;
  status?: "success" | "failed";
  req?: Request;
}

/**
 * Fire-and-forget user activity logger.
 * Never throws so user-facing requests are never blocked or broken.
 */
export const logUserActivity = (params: LogUserActivityParams): void => {
  void (async () => {
    try {
      let resolvedUsername = params.username || "";
      let resolvedEmail = params.email || "";

      if (params.userId && (!resolvedUsername || !resolvedEmail)) {
        const userDoc = await User.findById(params.userId).select(
          "personal_info.username personal_info.email"
        );
        if (userDoc) {
          resolvedUsername = resolvedUsername || userDoc.personal_info?.username || "";
          resolvedEmail = resolvedEmail || userDoc.personal_info?.email || "";
        }
      }

      const ipAddress =
        (params.req?.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
        params.req?.socket?.remoteAddress ||
        "";
      const userAgent = (params.req?.headers["user-agent"] as string) || "";

      await UserActivityLog.create({
        userId: params.userId || undefined,
        username: resolvedUsername,
        email: resolvedEmail,
        category: params.category,
        action: params.action,
        targetType: params.targetType || "",
        targetId: params.targetId || "",
        summary: params.summary,
        metadata: params.metadata || {},
        ipAddress,
        userAgent,
        status: params.status || "success",
      });
    } catch (err: any) {
      console.error("[UserActivityLogger] Failed to write activity log:", err?.message || err);
    }
  })();
};
