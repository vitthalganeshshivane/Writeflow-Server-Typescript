import mongoose, { Schema, Document } from "mongoose";

export interface IAdmin extends Document {
  username: string;
  email: string;
  password: string;
  fullname: string;
  role: "superadmin" | "admin" | "editor" | "moderator";
  permissions: string[];
  isActive: boolean;
  avatar: string;
  lastLogin?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const adminSchema = new Schema<IAdmin>(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      minlength: [3, "Username must be at least 3 characters"],
      index: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    password: {
      type: String,
      required: true,
    },
    fullname: {
      type: String,
      required: true,
      trim: true,
    },
    role: {
      type: String,
      enum: ["superadmin", "admin", "editor", "moderator"],
      default: "admin",
      index: true,
    },
    permissions: {
      type: [String],
      default: ["manage_content", "view_analytics", "manage_announcements"],
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    avatar: {
      type: String,
      default: () => {
        return `https://api.dicebear.com/6.x/bottts/svg?seed=${Math.random().toString(36).substring(7)}`;
      },
    },
    lastLogin: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model<IAdmin>("admins", adminSchema);
