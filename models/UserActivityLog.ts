import mongoose, { Schema, Document } from "mongoose";

export type ActivityCategory =
  | "auth"
  | "profile"
  | "blog"
  | "engagement"
  | "series"
  | "thread"
  | "media"
  | "ai"
  | "newsletter"
  | "journal";

export interface IUserActivityLog extends Document {
  userId?: mongoose.Types.ObjectId;
  username?: string;
  email?: string;
  category: ActivityCategory;
  action: string;
  targetType?: string;
  targetId?: string;
  summary: string;
  metadata?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
  status: "success" | "failed";
  createdAt: Date;
}

const userActivityLogSchema = new Schema<IUserActivityLog>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "users",
      index: true,
    },
    username: {
      type: String,
      default: "",
      index: true,
    },
    email: {
      type: String,
      default: "",
      index: true,
    },
    category: {
      type: String,
      enum: ["auth", "profile", "blog", "engagement", "series", "thread", "media", "ai", "newsletter", "journal"],
      required: true,
      index: true,
    },
    action: {
      type: String,
      required: true,
      index: true,
    },
    targetType: {
      type: String,
      default: "",
      index: true,
    },
    targetId: {
      type: String,
      default: "",
    },
    summary: {
      type: String,
      required: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
    ipAddress: {
      type: String,
      default: "",
    },
    userAgent: {
      type: String,
      default: "",
    },
    status: {
      type: String,
      enum: ["success", "failed"],
      default: "success",
      index: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

userActivityLogSchema.index({ createdAt: -1 });
userActivityLogSchema.index({ category: 1, createdAt: -1 });
userActivityLogSchema.index({ action: 1, createdAt: -1 });
userActivityLogSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.model<IUserActivityLog>("user_activity_logs", userActivityLogSchema);
