import mongoose, { Schema, Document } from "mongoose";

export interface IJournal extends Document {
  journal_id: string;
  type: "diary" | "book";
  title: string;
  subtitle?: string;
  description?: string;
  coverImage?: string;
  genre?: string;
  author: mongoose.Types.ObjectId;
  visibility: "private" | "unlisted" | "public";
  shareToken: string;
  status: "writing" | "editing" | "completed";
  targetWordCount: number;
  entryOrder: mongoose.Types.ObjectId[];
  isVaultProtected: boolean;
  totalWords: number;
  totalEntries: number;
  publishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const journalSchema = new Schema<IJournal>(
  {
    journal_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    type: {
      type: String,
      enum: ["diary", "book"],
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    subtitle: {
      type: String,
      default: "",
      trim: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    coverImage: {
      type: String,
      default: "",
    },
    genre: {
      type: String,
      default: "",
      trim: true,
    },
    author: {
      type: Schema.Types.ObjectId,
      ref: "users",
      required: true,
      index: true,
    },
    visibility: {
      type: String,
      enum: ["private", "unlisted", "public"],
      default: "private",
      index: true,
    },
    shareToken: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    status: {
      type: String,
      enum: ["writing", "editing", "completed"],
      default: "writing",
    },
    targetWordCount: {
      type: Number,
      default: 0,
    },
    entryOrder: [
      {
        type: Schema.Types.ObjectId,
        ref: "journal_entries",
      },
    ],
    isVaultProtected: {
      type: Boolean,
      default: false,
    },
    totalWords: {
      type: Number,
      default: 0,
    },
    totalEntries: {
      type: Number,
      default: 0,
    },
    publishedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

journalSchema.index({ author: 1, type: 1, updatedAt: -1 });
journalSchema.index({ visibility: 1, type: 1, publishedAt: -1 });

export default mongoose.model<IJournal>("journals", journalSchema);
