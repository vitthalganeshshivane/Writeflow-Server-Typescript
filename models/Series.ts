import mongoose, { Schema, Document } from "mongoose";

export interface ISeries extends Document {
  series_id: string;
  title: string;
  description: string;
  banner: string;
  author: mongoose.Types.ObjectId;
  blogs: mongoose.Types.ObjectId[];
  favorites: mongoose.Types.ObjectId[];
  favorites_count: number;
  createdAt: Date;
  updatedAt: Date;
}

const seriesSchema = new Schema<ISeries>(
  {
    series_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: "",
    },
    banner: {
      type: String,
      default: "",
    },
    author: {
      type: Schema.Types.ObjectId,
      required: true,
      ref: "users",
      index: true,
    },
    blogs: [
      {
        type: Schema.Types.ObjectId,
        ref: "blogs",
      },
    ],
    favorites: [
      {
        type: Schema.Types.ObjectId,
        ref: "users",
      },
    ],
    favorites_count: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model<ISeries>("series", seriesSchema);
