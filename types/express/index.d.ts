import { Request } from "express";

export interface AuthRequest extends Request {
  user?: string;
  admin?: boolean;
}

export interface AdminTokenPayload {
  adminId: string;
  username: string;
  email: string;
  role: "superadmin" | "admin" | "editor" | "moderator";
  permissions: string[];
}

export interface AdminRequest extends Request {
  adminUser?: AdminTokenPayload;
}
