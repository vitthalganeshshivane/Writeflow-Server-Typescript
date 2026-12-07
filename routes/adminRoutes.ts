import express from "express";
import {
  adminLogin,
  adminMe,
  adminChangePassword,
} from "../controllers/admin/adminAuthController";
import {
  getOverviewStats,
  getGrowthTrends,
} from "../controllers/admin/adminAnalyticsController";
import {
  getAdminUsers,
  getAdminUserDetails,
  updateAccountPermissions,
} from "../controllers/admin/adminUserController";
import {
  getAdminBlogs,
  deleteBlogByAdmin,
  getAdminComments,
  deleteCommentByAdmin,
} from "../controllers/admin/adminContentController";
import {
  getAnnouncements,
  createAnnouncement,
  updateAnnouncement,
  deleteAnnouncement,
  getActivePublicAnnouncements,
} from "../controllers/admin/adminAnnouncementController";
import {
  getSubscribers,
  addSubscriberByAdmin,
  toggleSubscriberStatus,
  deleteSubscriberByAdmin,
  exportSubscribersCsv,
  getCampaigns,
  getCampaignById,
  createCampaign,
  updateCampaign,
  deleteCampaign,
  sendCampaignNow,
} from "../controllers/admin/adminNewsletterController";
import {
  getTemplates,
  createTemplate,
  getTemplateById,
  updateTemplate,
  deleteTemplate,
  sendTestTemplateEmail,
} from "../controllers/admin/adminTemplateController";
import { getSystemTelemetry, getAdminLogs, getUserActivityLogs } from "../controllers/admin/adminSystemController";
import { verifyAdminJWT, requireAdminRole } from "../middlewares/verifyAdminJWT";

const router = express.Router();

// Public Admin Auth
router.post("/auth/login", adminLogin);

// Public Announcement feed for website banner
router.get("/announcements/active", getActivePublicAnnouncements);

// Protected Admin Subsystem (all routes below require verified Superadmin JWT)
router.use(verifyAdminJWT, requireAdminRole(["superadmin"]));

// Admin Profile & Auth
router.get("/auth/me", adminMe);
router.post("/auth/change-password", adminChangePassword);

// Analytics
router.get("/analytics/overview", getOverviewStats);
router.get("/analytics/growth", getGrowthTrends);

// User Management
router.get("/users", getAdminUsers);
router.get("/users/:id", getAdminUserDetails);
router.put("/users/:id/permissions", updateAccountPermissions);

// Content Management
router.get("/blogs", getAdminBlogs);
router.delete("/blogs/:blog_id", deleteBlogByAdmin);
router.get("/comments", getAdminComments);
router.delete("/comments/:id", deleteCommentByAdmin);

// Announcements
router.get("/announcements", getAnnouncements);
router.post("/announcements", createAnnouncement);
router.put("/announcements/:id", updateAnnouncement);
router.delete("/announcements/:id", deleteAnnouncement);

// Newsletter & Campaigns
router.get("/subscribers", getSubscribers);
router.get("/subscribers/export", exportSubscribersCsv);
router.post("/subscribers", addSubscriberByAdmin);
router.patch("/subscribers/:id/status", toggleSubscriberStatus);
router.delete("/subscribers/:id", deleteSubscriberByAdmin);
router.get("/campaigns", getCampaigns);
router.get("/campaigns/:id", getCampaignById);
router.post("/campaigns", createCampaign);
router.put("/campaigns/:id", updateCampaign);
router.delete("/campaigns/:id", deleteCampaign);
router.post("/campaigns/:id/send", sendCampaignNow);

// Email Template Studio
router.get("/templates", getTemplates);
router.post("/templates", createTemplate);
router.get("/templates/:id", getTemplateById);
router.put("/templates/:id", updateTemplate);
router.delete("/templates/:id", deleteTemplate);
router.post("/templates/:id/test", sendTestTemplateEmail);

// System Health & Diagnostics
router.get("/system/health", getSystemTelemetry);
router.get("/logs", getAdminLogs);
router.get("/user-activity", getUserActivityLogs);

export default router;
