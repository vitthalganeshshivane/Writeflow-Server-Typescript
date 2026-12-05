import mongoose, { Schema, Document } from "mongoose";

export interface ISubscriber extends Document {
  email: string;
  name?: string;
  status: "subscribed" | "unsubscribed" | "pending";
  source: "footer" | "modal" | "blog_sidebar" | "admin_import";
  unsubscribeToken: string;
  tags?: string[];
  subscribedAt: Date;
  unsubscribedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const subscriberSchema = new Schema<ISubscriber>(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    name: {
      type: String,
      default: "",
      trim: true,
    },
    status: {
      type: String,
      enum: ["subscribed", "unsubscribed", "pending"],
      default: "subscribed",
      index: true,
    },
    source: {
      type: String,
      enum: ["footer", "modal", "blog_sidebar", "admin_import"],
      default: "footer",
    },
    unsubscribeToken: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    tags: {
      type: [String],
      default: ["general"],
    },
    subscribedAt: {
      type: Date,
      default: Date.now,
    },
    unsubscribedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model<ISubscriber>("subscribers", subscriberSchema);
