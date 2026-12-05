import { Response } from "express";
import { AuthRequest } from "../types/express";
import { generateUploadURL } from "../utils/generateUploadURL";
import { logUserActivity } from "../utils/userActivityLogger";

export const getUploadURL = async (req: AuthRequest, res: Response) => {
  try {
    const url = await generateUploadURL();

    if (req.user) {
      logUserActivity({
        userId: String(req.user),
        category: "media",
        action: "MEDIA_UPLOAD_REQUESTED",
        targetType: "upload",
        summary: "Generated S3 pre-signed image upload URL",
        req,
      });
    }

    return res.status(200).json({ uploadURL: url });
  } catch (err: any) {
    console.error(err.message);
    return res.status(500).json({ error: err.message });
  }
};
