import mongoose, { Schema, Document } from "mongoose";

export interface IAnnouncement extends Document {
  title: string;
  content: string;
  type: "feature" | "news" | "maintenance" | "update";
  priority: "low" | "medium" | "high" | "urgent";
  status: "draft" | "published" | "archived";
  targetAudience: "all" | "users" | "guests";
  ctaText?: string;
  ctaLink?: string;
  startsAt: Date;
  expiresAt?: Date;
  dismissible: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const announcementSchema = new Schema<IAnnouncement>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
    },
    type: {
      type: String,
      enum: ["feature", "news", "maintenance", "update"],
      default: "news",
      index: true,
    },
    priority: {
      type: String,
      enum: ["low", "medium", "high", "urgent"],
      default: "low",
      index: true,
    },
    status: {
      type: String,
      enum: ["draft", "published", "archived"],
      default: "published",
      index: true,
    },
    targetAudience: {
      type: String,
      enum: ["all", "users", "guests"],
      default: "all",
    },
    ctaText: {
      type: String,
      default: "",
    },
    ctaLink: {
      type: String,
      default: "",
    },
    startsAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    expiresAt: {
      type: Date,
      index: true,
    },
    dismissible: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "admins",
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model<IAnnouncement>("announcements", announcementSchema);
