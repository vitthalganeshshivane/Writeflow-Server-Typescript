import { Response } from "express";
import { AdminRequest } from "../../types/express";
import Blog from "../../models/Blog";
import Comment from "../../models/Comment";
import Notification from "../../models/Notification";
import User from "../../models/User";
import { logAdminAction } from "../../utils/adminLogger";

export const getAdminBlogs = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
    const limit = Math.min(50, parseInt(req.query.limit as string, 10) || 15);
    const filter = (req.query.filter as string || "all").toLowerCase();
    const search = (req.query.search as string || "").trim();

    const query: any = {};
    if (filter === "published") query.draft = false;
    if (filter === "draft") query.draft = true;

    if (search) {
      query.$or = [
        { title: { $regex: search, $options: "i" } },
        { tags: { $in: [new RegExp(search, "i")] } },
      ];
    }

    const [blogs, total] = await Promise.all([
      Blog.find(query)
        .sort({ publishedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate("author", "personal_info.fullname personal_info.username personal_info.profile_img")
        .select("blog_id title banner des draft activity tags publishedAt"),
      Blog.countDocuments(query),
    ]);

    res.status(200).json({
      blogs,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err: any) {
    console.error("[AdminContent] Error fetching blogs:", err);
    res.status(500).json({ error: "Failed to retrieve blogs." });
  }
};

export const deleteBlogByAdmin = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const blog_id = String(req.params.blog_id);

    const blog = await Blog.findOne({ blog_id });
    if (!blog) {
      res.status(404).json({ error: "Blog post not found." });
      return;
    }

    await Promise.all([
      Notification.deleteMany({ blog: blog._id }),
      Comment.deleteMany({ blog_id: blog._id }),
      User.findOneAndUpdate(
        { _id: blog.author },
        {
          $pull: { blogs: blog._id },
          $inc: { "account_info.total_posts": blog.draft ? 0 : -1 },
        }
      ),
      Blog.findOneAndDelete({ blog_id }),
    ]);

    if (req.adminUser) {
      await logAdminAction({
        adminId: req.adminUser.adminId,
        adminUsername: req.adminUser.username,
        action: "BLOG_DELETED_BY_ADMIN",
        targetType: "blog",
        targetId: blog_id,
        details: { title: blog.title, author: String(blog.author) },
        req,
      });
    }

    res.status(200).json({ message: "Blog removed successfully by administrator." });
  } catch (err: any) {
    console.error("[AdminContent] Delete blog error:", err);
    res.status(500).json({ error: "Failed to delete blog." });
  }
};

export const getAdminComments = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
    const limit = Math.min(50, parseInt(req.query.limit as string, 10) || 20);

    const [comments, total] = await Promise.all([
      Comment.find()
        .sort({ commentedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate("commented_by", "personal_info.fullname personal_info.username personal_info.profile_img")
        .populate("blog_id", "blog_id title")
        .select("comment commentedAt isReply children"),
      Comment.countDocuments(),
    ]);

    res.status(200).json({
      comments,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to fetch comments." });
  }
};

export const deleteCommentByAdmin = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);

    const comment = await Comment.findById(id);
    if (!comment) {
      res.status(404).json({ error: "Comment not found." });
      return;
    }

    await Promise.all([
      Comment.deleteMany({ _id: { $in: comment.children } }),
      Notification.deleteMany({ comment: id }),
      Comment.findByIdAndDelete(id),
    ]);

    if (req.adminUser) {
      await logAdminAction({
        adminId: req.adminUser.adminId,
        adminUsername: req.adminUser.username,
        action: "COMMENT_DELETED_BY_ADMIN",
        targetType: "comment",
        targetId: id,
        req,
      });
    }

    res.status(200).json({ message: "Comment deleted successfully." });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to delete comment." });
  }
};
