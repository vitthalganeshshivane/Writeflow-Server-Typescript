import { Response } from "express";
import { AdminRequest } from "../../types/express";
import User from "../../models/User";
import Blog from "../../models/Blog";
import { logAdminAction } from "../../utils/adminLogger";

export const getAdminUsers = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
    const limit = Math.min(50, parseInt(req.query.limit as string, 10) || 15);
    const search = (req.query.search as string || "").trim();

    const query: any = {};
    if (search) {
      query.$or = [
        { "personal_info.fullname": { $regex: search, $options: "i" } },
        { "personal_info.email": { $regex: search, $options: "i" } },
        { "personal_info.username": { $regex: search, $options: "i" } },
      ];
    }

    const [users, total] = await Promise.all([
      User.find(query)
        .sort({ joinedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select("-personal_info.password"),
      User.countDocuments(query),
    ]);

    res.status(200).json({
      users,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err: any) {
    console.error("[AdminUser] Error fetching users:", err);
    res.status(500).json({ error: "Failed to retrieve user list." });
  }
};

export const getAdminUserDetails = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const user = await User.findById(id).select("-personal_info.password");
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    const blogs = await Blog.find({ author: id })
      .sort({ publishedAt: -1 })
      .select("blog_id title banner draft activity publishedAt");

    res.status(200).json({
      user,
      blogs,
    });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to load user details." });
  }
};

export const updateAccountPermissions = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { canPublish, isSuspended } = req.body;

    const user = await User.findById(id);
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    let updated = false;
    if (typeof canPublish === "boolean") {
      user.admin = canPublish;
      updated = true;
    }
    if (typeof isSuspended === "boolean") {
      (user as any).isSuspended = isSuspended;
      updated = true;
    }

    if (updated) {
      await user.save();
    }

    if (req.adminUser) {
      await logAdminAction({
        adminId: req.adminUser.adminId,
        adminUsername: req.adminUser.username,
        action:
          typeof isSuspended === "boolean"
            ? isSuspended
              ? "USER_SUSPENDED"
              : "USER_UNSUSPENDED"
            : "USER_PERMISSION_UPDATE",
        targetType: "user",
        targetId: String(user._id),
        details: {
          ...(typeof canPublish === "boolean" ? { canPublish } : {}),
          ...(typeof isSuspended === "boolean" ? { isSuspended } : {}),
        },
        req,
      });
    }

    res.status(200).json({
      message: "User account updated successfully.",
      user: {
        id: user._id,
        canPublish: user.admin,
        isSuspended: Boolean((user as any).isSuspended),
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to update user permissions." });
  }
};
