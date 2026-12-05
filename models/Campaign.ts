import mongoose, { Schema, Document } from "mongoose";

export interface ICampaignStats {
  totalRecipients: number;
  sentCount: number;
  failedCount: number;
}

export interface ICampaign extends Document {
  title: string;
  description?: string;
  subject: string;
  previewText?: string;
  contentHtml: string;
  templateRef?: mongoose.Types.ObjectId;
  templateId?: string;
  targetAudience: "all_subscribers" | "active_users" | "test";
  status: "draft" | "scheduled" | "sending" | "completed" | "failed";
  scheduledAt?: Date;
  scheduledAtIST?: string;
  sentAt?: Date;
  stats: ICampaignStats;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const campaignSchema = new Schema<ICampaign>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
    },
    previewText: {
      type: String,
      default: "",
    },
    contentHtml: {
      type: String,
      required: true,
    },
    templateRef: {
      type: Schema.Types.ObjectId,
      ref: "email_templates",
    },
    templateId: {
      type: String,
      default: "custom",
    },
    targetAudience: {
      type: String,
      enum: ["all_subscribers", "active_users", "test"],
      default: "all_subscribers",
    },
    status: {
      type: String,
      enum: ["draft", "scheduled", "sending", "completed", "failed"],
      default: "draft",
      index: true,
    },
    scheduledAt: {
      type: Date,
      index: true,
    },
    scheduledAtIST: {
      type: String,
      default: "",
    },
    sentAt: {
      type: Date,
    },
    stats: {
      totalRecipients: { type: Number, default: 0 },
      sentCount: { type: Number, default: 0 },
      failedCount: { type: Number, default: 0 },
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

export default mongoose.model<ICampaign>("campaigns", campaignSchema);
