import jwt from "jsonwebtoken";
import { Response, NextFunction } from "express";
import { AdminRequest, AdminTokenPayload } from "../types/express";
import Admin from "../models/Admin";

export const getAdminJwtSecret = (): string => {
  return process.env.ADMIN_JWT_SECRET || `${process.env.JWT_SECRET || "writeflow_jwt_secret"}_admin_secret`;
};

export const verifyAdminJWT = async (
  req: AdminRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({ error: "Access denied. No admin token provided." });
      return;
    }

    const token = authHeader.split(" ")[1];
    const secret = getAdminJwtSecret();

    const decoded = jwt.verify(token, secret) as AdminTokenPayload;

    // Verify admin is still active in database
    const adminDoc = await Admin.findById(decoded.adminId);
    if (!adminDoc || !adminDoc.isActive) {
      res.status(403).json({ error: "Admin account is deactivated or no longer exists." });
      return;
    }

    req.adminUser = {
      adminId: String(adminDoc._id),
      username: adminDoc.username,
      email: adminDoc.email,
      role: adminDoc.role,
      permissions: adminDoc.permissions || [],
    };

    next();
  } catch (err: any) {
    res.status(401).json({ error: "Invalid or expired admin session token." });
  }
};

export const requireAdminRole = (allowedRoles: Array<"superadmin" | "admin" | "editor" | "moderator">) => {
  return (req: AdminRequest, res: Response, next: NextFunction): void => {
    if (!req.adminUser) {
      res.status(401).json({ error: "Unauthorized admin request." });
      return;
    }

    if (!allowedRoles.includes(req.adminUser.role)) {
      res.status(403).json({
        error: `Insufficient administrative permissions. Required one of: ${allowedRoles.join(", ")}`,
      });
      return;
    }

    next();
  };
};

export default verifyAdminJWT;
