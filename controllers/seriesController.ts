import { Response } from "express";
import { AuthRequest } from "../types/express";
import { nanoid } from "nanoid";
import Series from "../models/Series";
import Blog from "../models/Blog";
import User from "../models/User";
import mongoose from "mongoose";
import { logUserActivity } from "../utils/userActivityLogger";

// Generate URL slug from title
const generateSlug = (title: string): string => {
  const base = title
    .toLowerCase()
    .replace(/[^a-zA-Z0-9 ]/g, "")
    .replace(/\s+/g, "-")
    .trim();
  return `${base.slice(0, 40)}-${nanoid(6)}`;
};

export const createSeries = async (req: AuthRequest, res: Response) => {
  try {
    const authorId = req.user;
    const { title, description = "", banner = "", blogs = [] } = req.body;

    if (!title || !title.trim().length) {
      return res.status(400).json({ error: "Series title is required" });
    }

    const series_id = generateSlug(title);

    // Resolve any blog strings (blog_id or ObjectId) to actual MongoDB ObjectIds
    let blogObjectIds: mongoose.Types.ObjectId[] = [];
    if (Array.isArray(blogs) && blogs.length) {
      const foundBlogs = await Blog.find({
        $or: [{ _id: { $in: blogs.filter((b: any) => mongoose.Types.ObjectId.isValid(b)) } }, { blog_id: { $in: blogs } }],
        author: authorId,
      }).select("_id");
      blogObjectIds = foundBlogs.map((b) => b._id as mongoose.Types.ObjectId);
    }

    const newSeries = new Series({
      series_id,
      title: title.trim(),
      description,
      banner,
      author: authorId,
      blogs: blogObjectIds,
    });

    const savedSeries = await newSeries.save();

    // Link blogs to this series
    if (blogObjectIds.length) {
      await Blog.updateMany(
        { _id: { $in: blogObjectIds } },
        { $set: { series: savedSeries._id } }
      );
    }

    logUserActivity({
      userId: String(authorId),
      category: "series",
      action: "SERIES_CREATED",
      targetType: "series",
      targetId: savedSeries.series_id,
      summary: `Created series "${savedSeries.title}"`,
      metadata: { series_id: savedSeries.series_id, title: savedSeries.title },
      req,
    });

    return res.status(201).json({
      status: "success",
      series: savedSeries,
      message: "Series created successfully",
    });
  } catch (err: any) {
    console.error("Create Series Error:", err);
    return res.status(500).json({ error: err.message || "Internal server error" });
  }
};

export const updateSeries = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user;
    const admin = req.admin;
    const { series_id, title, description, banner, blogs } = req.body;

    if (!series_id) {
      return res.status(400).json({ error: "Series ID is required" });
    }

    const series = await Series.findOne({ series_id });
    if (!series) {
      return res.status(404).json({ error: "Series not found" });
    }

    if (series.author.toString() !== userId && !admin) {
      return res.status(403).json({ error: "Unauthorized to edit this series" });
    }

    if (title && title.trim().length) {
      series.title = title.trim();
    }
    if (description !== undefined) series.description = description;
    if (banner !== undefined) series.banner = banner;

    if (Array.isArray(blogs)) {
      const foundBlogs = await Blog.find({
        $or: [{ _id: { $in: blogs.filter((b: any) => mongoose.Types.ObjectId.isValid(b)) } }, { blog_id: { $in: blogs } }],
        author: series.author,
      }).select("_id");

      const newBlogObjectIds = foundBlogs.map((b) => b._id as mongoose.Types.ObjectId);

      // Unlink blogs that were removed
      const oldBlogIds = series.blogs.map((b) => b.toString());
      const removedBlogIds = oldBlogIds.filter((bId) => !newBlogObjectIds.some((nId) => nId.toString() === bId));

      if (removedBlogIds.length) {
        await Blog.updateMany(
          { _id: { $in: removedBlogIds } },
          { $set: { series: null } }
        );
      }

      // Link newly added blogs
      if (newBlogObjectIds.length) {
        await Blog.updateMany(
          { _id: { $in: newBlogObjectIds } },
          { $set: { series: series._id } }
        );
      }

      series.blogs = newBlogObjectIds;
    }

    const updated = await series.save();
    logUserActivity({
      userId: String(userId),
      category: "series",
      action: "SERIES_UPDATED",
      targetType: "series",
      targetId: updated.series_id,
      summary: `Updated series "${updated.title}"`,
      metadata: { series_id: updated.series_id, title: updated.title },
      req,
    });
    return res.status(200).json({
      status: "success",
      series: updated,
      message: "Series updated successfully",
    });
  } catch (err: any) {
    console.error("Update Series Error:", err);
    return res.status(500).json({ error: err.message || "Internal server error" });
  }
};

export const deleteSeries = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user;
    const admin = req.admin;
    const { series_id } = req.body;

    if (!series_id) {
      return res.status(400).json({ error: "Series ID is required" });
    }

    const series = await Series.findOne({ series_id });
    if (!series) {
      return res.status(404).json({ error: "Series not found" });
    }

    if (series.author.toString() !== userId && !admin) {
      return res.status(403).json({ error: "Unauthorized to delete this series" });
    }

    // Unset series on blogs
    await Blog.updateMany(
      { series: series._id },
      { $set: { series: null } }
    );

    // Remove from users' favorites
    await User.updateMany(
      { favorite_series: series._id },
      { $pull: { favorite_series: series._id } }
    );

    await Series.findByIdAndDelete(series._id);

    logUserActivity({
      userId: String(userId),
      category: "series",
      action: "SERIES_DELETED",
      targetType: "series",
      targetId: series.series_id,
      summary: `Deleted series "${series.title}"`,
      metadata: { series_id: series.series_id, title: series.title },
      req,
    });

    return res.status(200).json({
      status: "success",
      message: "Series deleted successfully",
    });
  } catch (err: any) {
    console.error("Delete Series Error:", err);
    return res.status(500).json({ error: err.message || "Internal server error" });
  }
};

export const getSeries = async (req: any, res: Response) => {
  try {
    const { series_id, user_id } = req.body;

    if (!series_id) {
      return res.status(400).json({ error: "Series ID is required" });
    }

    const series = await Series.findOne({ series_id })
      .populate(
        "author",
        "personal_info.fullname personal_info.username personal_info.profile_img"
      )
      .populate({
        path: "blogs",
        select: "blog_id title des banner publishedAt activity tags draft is_featured",
      });

    if (!series) {
      return res.status(404).json({ error: "Series not found" });
    }

    let is_favorited = false;
    if (user_id && series.favorites) {
      is_favorited = series.favorites.some((f) => f.toString() === user_id);
    }

    return res.status(200).json({
      series,
      is_favorited,
    });
  } catch (err: any) {
    console.error("Get Series Error:", err);
    return res.status(500).json({ error: err.message || "Internal server error" });
  }
};

export const getUserSeries = async (req: any, res: Response) => {
  try {
    const { username, user_id } = req.body;

    let targetUserId = user_id;

    if (!targetUserId && username) {
      const user = await User.findOne({ "personal_info.username": username }).select("_id");
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }
      targetUserId = user._id;
    }

    if (!targetUserId) {
      return res.status(400).json({ error: "User ID or username is required" });
    }

    const seriesList = await Series.find({ author: targetUserId })
      .populate(
        "author",
        "personal_info.fullname personal_info.username personal_info.profile_img"
      )
      .populate("blogs", "blog_id title banner publishedAt activity")
      .sort({ createdAt: -1 });

    return res.status(200).json({ series: seriesList });
  } catch (err: any) {
    console.error("Get User Series Error:", err);
    return res.status(500).json({ error: err.message || "Internal server error" });
  }
};

export const toggleFavoriteSeries = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user;
    const { series_id } = req.body;

    if (!series_id) {
      return res.status(400).json({ error: "Series ID is required" });
    }

    const series = await Series.findOne({ series_id });
    if (!series) {
      return res.status(404).json({ error: "Series not found" });
    }

    const isFav = series.favorites.some((f) => f.toString() === userId);

    if (isFav) {
      // Remove favorite
      await Series.findByIdAndUpdate(series._id, {
        $pull: { favorites: userId },
        $inc: { favorites_count: -1 },
      });
      await User.findByIdAndUpdate(userId, {
        $pull: { favorite_series: series._id },
      });
      logUserActivity({
        userId: String(userId),
        category: "series",
        action: "SERIES_UNFAVORITED",
        targetType: "series",
        targetId: series.series_id,
        summary: `Removed series "${series.title}" from favorites`,
        req,
      });
      return res.status(200).json({
        is_favorited: false,
        favorites_count: Math.max(0, series.favorites_count - 1),
      });
    } else {
      // Add favorite
      await Series.findByIdAndUpdate(series._id, {
        $addToSet: { favorites: userId },
        $inc: { favorites_count: 1 },
      });
      await User.findByIdAndUpdate(userId, {
        $addToSet: { favorite_series: series._id },
      });
      logUserActivity({
        userId: String(userId),
        category: "series",
        action: "SERIES_FAVORITED",
        targetType: "series",
        targetId: series.series_id,
        summary: `Bookmarked series "${series.title}"`,
        req,
      });
      return res.status(200).json({
        is_favorited: true,
        favorites_count: series.favorites_count + 1,
      });
    }
  } catch (err: any) {
    console.error("Toggle Favorite Series Error:", err);
    return res.status(500).json({ error: err.message || "Internal server error" });
  }
};

export const getFavoriteSeries = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user;

    const user = await User.findById(userId).populate({
      path: "favorite_series",
      populate: [
        {
          path: "author",
          select: "personal_info.fullname personal_info.username personal_info.profile_img",
        },
        {
          path: "blogs",
          select: "blog_id title banner publishedAt activity",
        },
      ],
    });

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    return res.status(200).json({
      series: user.favorite_series || [],
    });
  } catch (err: any) {
    console.error("Get Favorite Series Error:", err);
    return res.status(500).json({ error: err.message || "Internal server error" });
  }
};

export const getBlogSeriesContext = async (req: any, res: Response) => {
  try {
    const { blog_id } = req.body;

    if (!blog_id) {
      return res.status(400).json({ error: "Blog ID is required" });
    }

    const blog = await Blog.findOne({ blog_id }).select("_id series title");
    if (!blog || !blog.series) {
      return res.status(200).json({ seriesContext: null });
    }

    const series = await Series.findById(blog.series)
      .populate("author", "personal_info.fullname personal_info.username personal_info.profile_img")
      .populate({
        path: "blogs",
        select: "blog_id title banner publishedAt activity",
      });

    if (!series) {
      return res.status(200).json({ seriesContext: null });
    }

    const blogsList = (series.blogs as any[]) || [];
    const currentIndex = blogsList.findIndex(
      (b) => b._id.toString() === blog._id.toString() || b.blog_id === blog_id
    );

    const prev_blog = currentIndex > 0 ? blogsList[currentIndex - 1] : null;
    const next_blog = currentIndex >= 0 && currentIndex < blogsList.length - 1 ? blogsList[currentIndex + 1] : null;

    return res.status(200).json({
      seriesContext: {
        series_id: series.series_id,
        title: series.title,
        banner: series.banner,
        author: series.author,
        total_parts: blogsList.length,
        current_part: currentIndex >= 0 ? currentIndex + 1 : 1,
        prev_blog,
        next_blog,
        all_blogs: blogsList,
      },
    });
  } catch (err: any) {
    console.error("Get Blog Series Context Error:", err);
    return res.status(500).json({ error: err.message || "Internal server error" });
  }
};
