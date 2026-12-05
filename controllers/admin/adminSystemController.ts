import { Response } from "express";
import mongoose from "mongoose";
import { AdminRequest } from "../../types/express";
import AdminLog from "../../models/AdminLog";
import UserActivityLog from "../../models/UserActivityLog";

export const getSystemTelemetry = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    // 1. MongoDB Status
    const dbStateCodes: Record<number, string> = {
      0: "Disconnected",
      1: "Connected",
      2: "Connecting",
      3: "Disconnecting",
    };
    const dbStatus = dbStateCodes[mongoose.connection.readyState] || "Unknown";

    // 2. Veyron Gateway Connectivity check using native fetch with abort timeout
    const veyronUrl = process.env.VEYRON_GATEWAY_URL || "https://veyron-gateway.duckdns.org";
    let veyronHealth: any = { status: "unknown" };
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);
      const vRes = await fetch(`${veyronUrl}/api/v1/health`, { signal: controller.signal });
      clearTimeout(timeoutId);
      const data: any = await vRes.json().catch(() => ({}));
      veyronHealth = {
        status: vRes.status === 200 ? "healthy" : "warning",
        gatewayUrl: veyronUrl,
        uptime: data?.uptime || null,
      };
    } catch (vErr: any) {
      veyronHealth = {
        status: "unreachable",
        gatewayUrl: veyronUrl,
        error: vErr.message,
      };
    }

    // 3. Process Telemetry
    const memory = process.memoryUsage();
    const uptimeSeconds = Math.floor(process.uptime());

    res.status(200).json({
      system: {
        serverTime: new Date().toISOString(),
        nodeVersion: process.version,
        platform: process.platform,
        uptimeSeconds,
        environment: process.env.NODE_ENV || "production",
      },
      database: {
        status: dbStatus,
        host: mongoose.connection.host || "MongoDB Atlas",
        name: mongoose.connection.name || "default",
      },
      emailRelay: {
        primary: "Veyron SMTP Gateway",
        gatewayHealth: veyronHealth,
        hasVeyronApiKey: Boolean(process.env.VEYRON_API_KEY),
        hasFallbackSmtp: Boolean(process.env.EMAIL_USER && process.env.EMAIL_PASS),
      },
      resources: {
        heapUsedMB: Math.round((memory.heapUsed / 1024 / 1024) * 100) / 100,
        heapTotalMB: Math.round((memory.heapTotal / 1024 / 1024) * 100) / 100,
        rssMB: Math.round((memory.rss / 1024 / 1024) * 100) / 100,
      },
    });
  } catch (err: any) {
    console.error("[SystemTelemetry] Error:", err);
    res.status(500).json({ error: "Failed to gather telemetry." });
  }
};

export const getAdminLogs = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
    const limit = Math.min(100, parseInt(req.query.limit as string, 10) || 25);
    const action = (req.query.action as string || "").trim();
    const targetType = (req.query.targetType as string || "").trim();
    const search = (req.query.search as string || "").trim();

    const query: any = {};
    if (action) query.action = action;
    if (targetType) query.targetType = targetType;
    if (search) {
      query.$or = [
        { adminUsername: { $regex: search, $options: "i" } },
        { action: { $regex: search, $options: "i" } },
      ];
    }

    const [logs, total] = await Promise.all([
      AdminLog.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      AdminLog.countDocuments(query),
    ]);

    res.status(200).json({
      logs,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err: any) {
    console.error("[AdminLogs] Error fetching logs:", err);
    res.status(500).json({ error: "Failed to load audit logs." });
  }
};

export const getUserActivityLogs = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
    const limit = Math.min(100, parseInt(req.query.limit as string, 10) || 25);
    const category = (req.query.category as string || "").trim();
    const action = (req.query.action as string || "").trim();
    const status = (req.query.status as string || "").trim();
    const userId = (req.query.userId as string || "").trim();
    const search = (req.query.search as string || "").trim();
    const from = (req.query.from as string || "").trim();
    const to = (req.query.to as string || "").trim();

    const query: any = {};
    if (category) query.category = category;
    if (action) query.action = action;
    if (status) query.status = status;
    if (userId) query.userId = userId;

    if (from || to) {
      query.createdAt = {};
      if (from) {
        const fromDate = new Date(`${from}T00:00:00.000Z`);
        if (!isNaN(fromDate.getTime())) query.createdAt.$gte = fromDate;
      }
      if (to) {
        const toDate = new Date(`${to}T23:59:59.999Z`);
        if (!isNaN(toDate.getTime())) query.createdAt.$lte = toDate;
      }
      if (Object.keys(query.createdAt).length === 0) delete query.createdAt;
    }

    if (search) {
      query.$or = [
        { username: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
        { summary: { $regex: search, $options: "i" } },
        { action: { $regex: search, $options: "i" } },
        { targetId: { $regex: search, $options: "i" } },
        { ipAddress: { $regex: search, $options: "i" } },
      ];
    }

    const [logs, total, availableActions, categoryCounts] = await Promise.all([
      UserActivityLog.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      UserActivityLog.countDocuments(query),
      UserActivityLog.distinct("action"),
      UserActivityLog.aggregate([
        { $match: query },
        { $group: { _id: "$category", count: { $sum: 1 } } },
      ]),
    ]);

    res.status(200).json({
      logs,
      availableActions: availableActions.sort(),
      categoryCounts,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err: any) {
    console.error("[UserActivityLogs] Error fetching logs:", err);
    res.status(500).json({ error: "Failed to load user activity logs." });
  }
};
