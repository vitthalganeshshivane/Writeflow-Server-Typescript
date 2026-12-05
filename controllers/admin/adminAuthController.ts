import { Request, Response } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import Admin from "../../models/Admin";
import { AdminRequest } from "../../types/express";
import { getAdminJwtSecret } from "../../middlewares/verifyAdminJWT";
import { logAdminAction } from "../../utils/adminLogger";

export const adminLogin = async (req: Request, res: Response): Promise<void> => {
  try {
    const { identifier, password } = req.body;

    if (!identifier || !password) {
      res.status(400).json({ error: "Username or email and password are required." });
      return;
    }

    const cleanIdentifier = String(identifier).trim().toLowerCase();

    const admin = await Admin.findOne({
      $or: [{ username: cleanIdentifier }, { email: cleanIdentifier }],
    });

    if (!admin) {
      res.status(401).json({ error: "Invalid administrative credentials." });
      return;
    }

    if (!admin.isActive) {
      res.status(403).json({ error: "This administrator account is deactivated. Contact a Superadmin." });
      return;
    }

    const isMatch = await bcrypt.compare(password, admin.password);
    if (!isMatch) {
      res.status(401).json({ error: "Invalid administrative credentials." });
      return;
    }

    admin.lastLogin = new Date();
    await admin.save();

    const secret = getAdminJwtSecret();
    const token = jwt.sign(
      {
        adminId: String(admin._id),
        username: admin.username,
        email: admin.email,
        role: admin.role,
        permissions: admin.permissions,
      },
      secret,
      { expiresIn: "24h" }
    );

    await logAdminAction({
      adminId: admin._id,
      adminUsername: admin.username,
      action: "ADMIN_LOGIN",
      targetType: "admin_auth",
      targetId: String(admin._id),
      details: { role: admin.role },
      req,
    });

    res.status(200).json({
      message: "Admin authentication successful",
      admin_access_token: token,
      admin: {
        id: admin._id,
        username: admin.username,
        email: admin.email,
        fullname: admin.fullname,
        role: admin.role,
        permissions: admin.permissions,
        avatar: admin.avatar,
        lastLogin: admin.lastLogin,
      },
    });
  } catch (err: any) {
    console.error("[AdminAuth] Login error:", err);
    res.status(500).json({ error: "Internal server error during admin authentication." });
  }
};

export const adminMe = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    if (!req.adminUser) {
      res.status(401).json({ error: "Unauthorized." });
      return;
    }

    const admin = await Admin.findById(req.adminUser.adminId).select("-password");
    if (!admin) {
      res.status(404).json({ error: "Admin profile not found." });
      return;
    }

    res.status(200).json({ admin });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to fetch admin profile." });
  }
};

export const adminChangePassword = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    if (!req.adminUser) {
      res.status(401).json({ error: "Unauthorized." });
      return;
    }

    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword || newPassword.length < 8) {
      res.status(400).json({ error: "New password must be at least 8 characters long." });
      return;
    }

    const admin = await Admin.findById(req.adminUser.adminId);
    if (!admin) {
      res.status(404).json({ error: "Admin not found." });
      return;
    }

    const isMatch = await bcrypt.compare(currentPassword, admin.password);
    if (!isMatch) {
      res.status(400).json({ error: "Current password does not match." });
      return;
    }

    admin.password = await bcrypt.hash(newPassword, 10);
    await admin.save();

    await logAdminAction({
      adminId: admin._id,
      adminUsername: admin.username,
      action: "ADMIN_PASSWORD_CHANGED",
      targetType: "admin_auth",
      targetId: String(admin._id),
      req,
    });

    res.status(200).json({ message: "Password updated successfully." });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to update admin password." });
  }
};

/**
 * Idempotent superadmin bootstrapper.
 * Runs on startup to guarantee a Superadmin account exists.
 */
export const bootstrapInitialAdmin = async (): Promise<void> => {
  try {
    const adminCount = await Admin.countDocuments();
    if (adminCount === 0) {
      const email = process.env.ADMIN_BOOTSTRAP_EMAIL || "admin@writeflow.co";
      const username = process.env.ADMIN_BOOTSTRAP_USERNAME || "superadmin";
      const rawPassword = process.env.ADMIN_BOOTSTRAP_PASSWORD || "WriteflowAdmin2026!";
      const hashedPassword = await bcrypt.hash(rawPassword, 10);

      await Admin.create({
        username,
        email,
        password: hashedPassword,
        fullname: "Writeflow Superadmin",
        role: "superadmin",
        permissions: [
          "manage_users",
          "manage_content",
          "manage_announcements",
          "manage_newsletters",
          "view_analytics",
          "manage_system",
        ],
        isActive: true,
      });

      console.log(`[ADMIN BOOTSTRAP] Initial superadmin account created: ${username} (${email})`);
    }
  } catch (err: any) {
    console.error("[ADMIN BOOTSTRAP] Failed to check/bootstrap admin:", err.message);
  }
};
