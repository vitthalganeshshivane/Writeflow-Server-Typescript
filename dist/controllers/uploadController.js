"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getUploadURL = void 0;
const generateUploadURL_1 = require("../utils/generateUploadURL");
const userActivityLogger_1 = require("../utils/userActivityLogger");
const getUploadURL = async (req, res) => {
    try {
        const url = await (0, generateUploadURL_1.generateUploadURL)();
        if (req.user) {
            (0, userActivityLogger_1.logUserActivity)({
                userId: String(req.user),
                category: "media",
                action: "MEDIA_UPLOAD_REQUESTED",
                targetType: "upload",
                summary: "Generated S3 pre-signed image upload URL",
                req,
            });
        }
        return res.status(200).json({ uploadURL: url });
    }
    catch (err) {
        console.error(err.message);
        return res.status(500).json({ error: err.message });
    }
};
exports.getUploadURL = getUploadURL;
