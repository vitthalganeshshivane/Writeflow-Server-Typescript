"use strict";
console.log("[BOOT-1] Process started");
require("dotenv/config");
console.log("[BOOT-2] Env loaded");
const express = require("express");
const cors = require("cors");
console.log("[BOOT-3] Express and CORS loaded");
(async () => {
    try {
        console.log("[BOOT-4] Redis detached (running server without Redis/BullMQ)");
        console.log("[BOOT-12] Importing routes...");
        const authRoutes = require("./routes/authRoutes").default;
        console.log("[BOOT-13] authRoutes imported");
        const blogRoutes = require("./routes/blogRoutes").default;
        console.log("[BOOT-14] blogRoutes imported");
        const uploadRoutes = require("./routes/uploadRoutes").default;
        console.log("[BOOT-15] uploadRoutes imported");
        const userRoutes = require("./routes/userRoutes").default;
        console.log("[BOOT-16] userRoutes imported");
        const notificationRoutes = require("./routes/notificationRoutes").default;
        console.log("[BOOT-17] notificationRoutes imported");
        const agentRoutes = require("./routes/agentRoutes").default;
        console.log("[BOOT-18] agentRoutes imported");
        const threadRoutes = require("./routes/threadRoutes").default;
        console.log("[BOOT-19] threadRoutes imported");
        const seriesRoutes = require("./routes/seriesRoutes").default;
        console.log("[BOOT-20] seriesRoutes imported");
        const adminRoutes = require("./routes/adminRoutes").default;
        console.log("[BOOT-20b] adminRoutes imported");
        const newsletterRoutes = require("./routes/newsletterRoutes").default;
        console.log("[BOOT-20c] newsletterRoutes imported");
        const journalRoutes = require("./routes/journalRoutes").default;
        console.log("[BOOT-20d] journalRoutes imported");
        console.log("[BOOT-21] All routes imported");
        console.log("[BOOT-20] Connecting to MongoDB...");
        const connectDB = require("./config/db").default;
        await connectDB();
        console.log("[BOOT-21] MongoDB connected");
        // Bootstrap initial superadmin account if no admin accounts exist
        try {
            const { bootstrapInitialAdmin } = require("./controllers/admin/adminAuthController");
            await bootstrapInitialAdmin();
        }
        catch (e) {
            console.error("[BOOT-ADMIN] Bootstrap warning:", e.message);
        }
        // Seed default Writeflow Light email templates if empty
        try {
            const { seedDefaultTemplates } = require("./controllers/admin/adminTemplateController");
            await seedDefaultTemplates();
        }
        catch (e) {
            console.error("[BOOT-TEMPLATES] Warning:", e.message);
        }
        // Start background campaign scheduler daemon (IST-accurate execution on Render/Node.js)
        try {
            const { startCampaignScheduler } = require("./jobs/campaignScheduler");
            startCampaignScheduler();
        }
        catch (e) {
            console.error("[BOOT-SCHEDULER] Warning:", e.message);
        }
        const app = express();
        app.use(express.json({ limit: "50mb" }));
        app.use(express.urlencoded({ limit: "50mb", extended: true }));
        app.use(cors({
            origin: ["http://localhost:5173", process.env.FRONTEND_URL],
            credentials: true,
        }));
        console.log("[BOOT-22] Express middleware configured");
        // Lightweight health check - no DB/Redis, used for Render keep-alive and monitoring
        app.get("/health", (_req, res) => {
            res.set("Cache-Control", "no-store");
            res.status(200).json({ status: "ok", timestamp: new Date().toISOString(), uptime: process.uptime() });
        });
        app.head("/health", (_req, res) => {
            res.set("Cache-Control", "no-store");
            res.status(200).end();
        });
        console.log("[BOOT-23] Mounting routes...");
        app.use("/api/auth", authRoutes);
        app.use("/api/blog", blogRoutes);
        app.use("/api/upload", uploadRoutes);
        app.use("/api/user", userRoutes);
        app.use("/api/notification", notificationRoutes);
        app.use("/api/agent", agentRoutes);
        app.use("/api/thread", threadRoutes);
        app.use("/api/series", seriesRoutes);
        app.use("/api/admin", adminRoutes);
        app.use("/api/newsletter", newsletterRoutes);
        app.use("/api/journal", journalRoutes);
        app.get("/", (_req, res) => {
            res.send("The server is running");
        });
        console.log("[BOOT-24] Routes mounted");
        const PORT = process.env.PORT || 8000;
        console.log("[BOOT-25] Starting Express on port", PORT);
        app.listen(PORT, () => {
            console.log("[BOOT-26] Server listening on port", PORT);
            // Start self-ping to prevent Render free tier sleep (14m interval)
            // Requires RENDER_EXTERNAL_URL (auto-injected by Render) or KEEP_ALIVE_URL
            try {
                const { startSelfPing } = require("./utils/keepAlive");
                startSelfPing();
            }
            catch (e) {
                console.error("[keep-alive] failed to start", e.message);
            }
        });
    }
    catch (error) {
        console.error("[BOOT-ERROR] Server startup failed");
        console.error("error.name:", error.name);
        console.error("error.message:", error.message);
        console.error("error.stack:", error.stack);
        process.exit(1);
    }
})();
