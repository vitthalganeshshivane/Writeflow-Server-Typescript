"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.logout = exports.changePassword = exports.googleAuth = exports.signin = exports.signup = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const User_1 = __importDefault(require("../models/User"));
const nanoid_1 = require("nanoid");
const bcrypt_1 = __importDefault(require("bcrypt"));
const firebase_1 = require("../config/firebase");
const userActivityLogger_1 = require("../utils/userActivityLogger");
const emailService_1 = require("../services/email/emailService");
const emailRegex = /^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/;
const passwordRegex = /^(?=.*\d)(?=.*[a-z])(?=.*[A-Z]).{6,20}$/;
const formatDataToSend = (user) => {
    const access_token = jsonwebtoken_1.default.sign({ id: user._id, admin: user.admin }, process.env.JWT_SECRET, { expiresIn: "14d" });
    return {
        access_token,
        profile_img: user.personal_info.profile_img,
        username: user.personal_info.username,
        fullname: user.personal_info.fullname,
        isAdmin: user.admin,
    };
};
const generateUsername = async (email) => {
    let username = email.split("@")[0];
    const exists = await User_1.default.exists({
        "personal_info.username": username,
    });
    if (exists) {
        username += (0, nanoid_1.nanoid)().substring(0, 3);
    }
    return username;
};
const signup = async (req, res) => {
    try {
        const { fullname, email, password } = req.body;
        if (fullname.length < 3) {
            return res
                .status(403)
                .json({ error: "Fullname must be at least 3 letters long" });
        }
        if (!email.length) {
            return res.status(403).json({ error: "Enter email" });
        }
        if (!emailRegex.test(email)) {
            return res.status(403).json({ error: "Email is invalid" });
        }
        if (!passwordRegex.test(password)) {
            return res.status(403).json({
                error: "Password should be 6-20 chars with 1 number, 1 lowercase, 1 uppercase",
            });
        }
        const hashedPassword = await bcrypt_1.default.hash(password, 10);
        const username = await generateUsername(email);
        const user = new User_1.default({
            personal_info: {
                fullname,
                email,
                password: hashedPassword,
                username,
            },
        });
        const savedUser = await user.save();
        (0, userActivityLogger_1.logUserActivity)({
            userId: String(savedUser._id),
            username: savedUser.personal_info.username,
            email: savedUser.personal_info.email,
            category: "auth",
            action: "USER_SIGNUP",
            targetType: "user",
            targetId: String(savedUser._id),
            summary: `Registered new account @${savedUser.personal_info.username}`,
            req,
        });
        void (0, emailService_1.sendWelcomeEmail)({
            name: savedUser.personal_info.fullname,
            email: savedUser.personal_info.email,
        }).catch((err) => {
            console.error("Welcome email failed:", err);
        });
        return res.status(200).json(formatDataToSend(savedUser));
    }
    catch (err) {
        if (err.code === 11000) {
            return res.status(500).json({ error: "Email already exists" });
        }
        return res.status(500).json({ error: err.message });
    }
};
exports.signup = signup;
const signin = async (req, res) => {
    try {
        const { email, password } = req.body;
        const user = await User_1.default.findOne({
            "personal_info.email": email,
        });
        if (!user) {
            return res.status(403).json({ error: "Email not found" });
        }
        if (user.isSuspended) {
            (0, userActivityLogger_1.logUserActivity)({
                userId: String(user._id),
                username: user.personal_info.username,
                email: user.personal_info.email,
                category: "auth",
                action: "USER_LOGIN_BLOCKED",
                targetType: "user",
                targetId: String(user._id),
                summary: `Blocked login attempt for suspended user @${user.personal_info.username}`,
                status: "failed",
                req,
            });
            return res.status(403).json({
                error: "Your account has been suspended. Please contact support.",
            });
        }
        if (user.google_auth) {
            return res.status(403).json({
                error: "Login using Google",
            });
        }
        if (!user.personal_info.password) {
            return res.status(403).json({
                error: "Account was created without a password. Please use Google Login.",
            });
        }
        const isMatch = await bcrypt_1.default.compare(password, user.personal_info.password);
        if (!isMatch) {
            (0, userActivityLogger_1.logUserActivity)({
                userId: String(user._id),
                username: user.personal_info.username,
                email: user.personal_info.email,
                category: "auth",
                action: "USER_LOGIN_FAILED",
                targetType: "user",
                targetId: String(user._id),
                summary: `Failed password login attempt for @${user.personal_info.username}`,
                status: "failed",
                req,
            });
            return res.status(403).json({ error: "Incorrect Password" });
        }
        (0, userActivityLogger_1.logUserActivity)({
            userId: String(user._id),
            username: user.personal_info.username,
            email: user.personal_info.email,
            category: "auth",
            action: "USER_LOGIN",
            targetType: "user",
            targetId: String(user._id),
            summary: `Signed in via email/password as @${user.personal_info.username}`,
            req,
        });
        return res.status(200).json(formatDataToSend(user));
    }
    catch (err) {
        return res.status(500).json({ error: err.message });
    }
};
exports.signin = signin;
const googleAuth = async (req, res) => {
    try {
        const { access_token } = req.body;
        const decodedUser = await firebase_1.firebaseAuth.verifyIdToken(access_token);
        const { email, name, picture } = decodedUser;
        const largePicture = picture?.replace("s96-c", "s384-c") || null;
        let user = await User_1.default.findOne({
            "personal_info.email": email,
        }).select("personal_info.fullname personal_info.username personal_info.profile_img google_auth admin isSuspended");
        if (user) {
            if (user.isSuspended) {
                return res.status(403).json({
                    error: "Your account has been suspended. Please contact support.",
                });
            }
            if (!user.google_auth) {
                return res.status(403).json({
                    error: "This email was registered without Google. Use password login.",
                });
            }
            (0, userActivityLogger_1.logUserActivity)({
                userId: String(user._id),
                username: user.personal_info.username,
                email: email || "",
                category: "auth",
                action: "USER_LOGIN_GOOGLE",
                targetType: "user",
                targetId: String(user._id),
                summary: `Signed in via Google OAuth as @${user.personal_info.username}`,
                req,
            });
        }
        else {
            const username = await generateUsername(email);
            user = new User_1.default({
                personal_info: {
                    fullname: name,
                    email,
                    username,
                    profile_img: largePicture,
                },
                google_auth: true,
            });
            await user.save();
            (0, userActivityLogger_1.logUserActivity)({
                userId: String(user._id),
                username: user.personal_info.username,
                email: email || "",
                category: "auth",
                action: "USER_SIGNUP_GOOGLE",
                targetType: "user",
                targetId: String(user._id),
                summary: `Registered via Google OAuth as @${user.personal_info.username}`,
                req,
            });
            void (0, emailService_1.sendWelcomeEmail)({
                name: name || username,
                email: email,
            }).catch((err) => {
                console.error("Welcome email failed:", err);
            });
        }
        return res.status(200).json(formatDataToSend(user));
    }
    catch (err) {
        console.error("Google auth error:", err);
        return res.status(500).json({
            error: "Google authentication failed",
        });
    }
};
exports.googleAuth = googleAuth;
const changePassword = async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;
        if (!passwordRegex.test(currentPassword) ||
            !passwordRegex.test(newPassword)) {
            return res.status(403).json({
                error: "Password should be 6 to 20 characters long with a numeric, 1 lowercase and 1 uppercase letters",
            });
        }
        const user = await User_1.default.findById(req.user);
        if (!user) {
            return res.status(404).json({ error: "User not found" });
        }
        if (user.google_auth) {
            return res.status(403).json({
                error: "You can't change password because you logged in with Google",
            });
        }
        if (!user.personal_info.password) {
            return res.status(400).json({
                error: "Password not set for this account",
            });
        }
        const isMatch = await bcrypt_1.default.compare(currentPassword, user.personal_info.password);
        if (!isMatch) {
            return res.status(403).json({ error: "Incorrect current password" });
        }
        const hashedPassword = await bcrypt_1.default.hash(newPassword, 10);
        await User_1.default.findByIdAndUpdate(req.user, {
            "personal_info.password": hashedPassword,
        });
        (0, userActivityLogger_1.logUserActivity)({
            userId: String(req.user),
            category: "auth",
            action: "USER_PASSWORD_CHANGED",
            targetType: "user",
            targetId: String(req.user),
            summary: "Changed account password",
            req,
        });
        return res.status(200).json({ status: "password changed" });
    }
    catch (err) {
        return res.status(500).json({
            error: "Some error occurred while changing the password, please try again later",
        });
    }
};
exports.changePassword = changePassword;
const logout = async (req, res) => {
    if (req.user) {
        (0, userActivityLogger_1.logUserActivity)({
            userId: String(req.user),
            category: "auth",
            action: "USER_LOGOUT",
            targetType: "user",
            targetId: String(req.user),
            summary: "Signed out of account",
            req,
        });
    }
    return res.status(200).json({ status: "logged_out" });
};
exports.logout = logout;
