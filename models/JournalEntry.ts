import mongoose, { Schema, Document } from "mongoose";

export interface IJournalEntry extends Document {
  entry_id: string;
  journal: mongoose.Types.ObjectId;
  author: mongoose.Types.ObjectId;
  title: string;
  partTitle?: string;
  entryDate?: string; // YYYY-MM-DD local calendar date for diaries
  mood?: string;
  content: any[];
  wordCount: number;
  isDraft: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const journalEntrySchema = new Schema<IJournalEntry>(
  {
    entry_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    journal: {
      type: Schema.Types.ObjectId,
      ref: "journals",
      required: true,
      index: true,
    },
    author: {
      type: Schema.Types.ObjectId,
      ref: "users",
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    partTitle: {
      type: String,
      default: "",
      trim: true,
    },
    entryDate: {
      type: String,
      default: "",
      index: true,
    },
    mood: {
      type: String,
      default: "",
      trim: true,
    },
    content: {
      type: [],
      default: [],
    },
    wordCount: {
      type: Number,
      default: 0,
    },
    isDraft: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

journalEntrySchema.index({ journal: 1, entryDate: -1, createdAt: -1 });

export default mongoose.model<IJournalEntry>("journal_entries", journalEntrySchema);
