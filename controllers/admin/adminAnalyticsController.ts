import { Response } from "express";
import { AdminRequest } from "../../types/express";
import User from "../../models/User";
import Blog from "../../models/Blog";
import Comment from "../../models/Comment";
import Series from "../../models/Series";
import Subscriber from "../../models/Subscriber";
import Campaign from "../../models/Campaign";

export const getOverviewStats = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      usersLast7Days,
      usersLast30Days,
      totalPublishedBlogs,
      totalDraftBlogs,
      totalComments,
      totalSeries,
      totalSubscribers,
      activeSubscribers,
      totalCampaigns,
      recentUsers,
      topBlogs,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ joinedAt: { $gte: sevenDaysAgo } }),
      User.countDocuments({ joinedAt: { $gte: thirtyDaysAgo } }),
      Blog.countDocuments({ draft: false }),
      Blog.countDocuments({ draft: true }),
      Comment.countDocuments(),
      Series.countDocuments(),
      Subscriber.countDocuments(),
      Subscriber.countDocuments({ status: "subscribed" }),
      Campaign.countDocuments(),
      User.find()
        .sort({ joinedAt: -1 })
        .limit(5)
        .select("personal_info.fullname personal_info.email personal_info.username personal_info.profile_img joinedAt admin"),
      Blog.find({ draft: false })
        .sort({ "activity.total_reads": -1, "activity.total_likes": -1 })
        .limit(5)
        .populate("author", "personal_info.fullname personal_info.username personal_info.profile_img")
        .select("blog_id title banner activity publishedAt"),
    ]);

    res.status(200).json({
      metrics: {
        totalUsers,
        usersLast7Days,
        usersLast30Days,
        totalPublishedBlogs,
        totalDraftBlogs,
        totalComments,
        totalSeries,
        totalSubscribers,
        activeSubscribers,
        totalCampaigns,
      },
      recentUsers,
      topBlogs,
    });
  } catch (err: any) {
    console.error("[AdminAnalytics] Overview stats error:", err);
    res.status(500).json({ error: "Failed to generate overview analytics." });
  }
};

export const getGrowthTrends = async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const days = parseInt(req.query.days as string, 10) || 30;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const [userGrowth, blogGrowth] = await Promise.all([
      User.aggregate([
        { $match: { joinedAt: { $gte: startDate } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$joinedAt" } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Blog.aggregate([
        { $match: { publishedAt: { $gte: startDate }, draft: false } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$publishedAt" } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
    ]);

    res.status(200).json({
      userGrowth,
      blogGrowth,
    });
  } catch (err: any) {
    console.error("[AdminAnalytics] Growth trends error:", err);
    res.status(500).json({ error: "Failed to calculate growth trends." });
  }
};
