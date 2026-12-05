import AdminLog from "../models/AdminLog";
import { Request } from "express";

interface LogActionParams {
  adminId: any;
  adminUsername: string;
  action: string;
  targetType: string;
  targetId?: string;
  details?: Record<string, any>;
  req?: Request;
}

export const logAdminAction = async ({
  adminId,
  adminUsername,
  action,
  targetType,
  targetId = "",
  details = {},
  req,
}: LogActionParams): Promise<void> => {
  try {
    const ip = req ? (req.headers["x-forwarded-for"] as string) || req.socket.remoteAddress || "" : "";
    const userAgent = req ? req.headers["user-agent"] || "" : "";

    await AdminLog.create({
      adminId,
      adminUsername,
      action,
      targetType,
      targetId,
      details,
      ip,
      userAgent,
    });
  } catch (err: any) {
    console.error("[AdminLog] Failed to record audit log:", err.message);
  }
};
