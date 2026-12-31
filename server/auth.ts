import passport from "passport";
import { Strategy as LocalStrategy } from "passport-local";
import { Express, Request } from "express";
import session from "express-session";
import { scrypt, randomBytes, timingSafeEqual } from "crypto";
import { promisify } from "util";
import multer from "multer";
import path from "path";
import fs from "fs";
import { storage } from "./storage";
import { User as SelectUser } from "@shared/schema";
import { AVATARS, avatarPath } from "@shared/avatars";
import { limitLogin, loginWorked } from "./security";

// Set up storage for profile photos
const profilePhotoDir = path.join(process.cwd(), 'uploads', 'profiles');

// Create directory if it doesn't exist
if (!fs.existsSync(profilePhotoDir)){
  fs.mkdirSync(profilePhotoDir, { recursive: true });
}

// Configure multer for profile photo uploads
const profilePhotoStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, profilePhotoDir);
  },
  filename: (_req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    // From the checked type, not the sent name, so nothing can be saved as .html
    const ext = file.mimetype === 'image/png' ? '.png' : '.jpg';
    cb(null, `profile-${uniqueSuffix}${ext}`);
  }
});

// Set up file filter to restrict file types
const fileFilter = (_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
  // Accept only jpg, jpeg, png files
  if (file.mimetype === 'image/jpeg' || file.mimetype === 'image/jpg' || file.mimetype === 'image/png') {
    cb(null, true);
  } else {
    cb(null, false);
  }
};

// Initialize multer upload
const upload = multer({ 
  storage: profilePhotoStorage,
  limits: {
    fileSize: 2 * 1024 * 1024, // 2MB max file size
  },
  fileFilter
});

declare global {
  namespace Express {
    interface User extends SelectUser {}
  }
}

const scryptAsync = promisify(scrypt);

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const buf = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${buf.toString("hex")}.${salt}`;
}

async function comparePasswords(supplied: string, stored: string) {
  // Check if this is a hashed password (contains a period)
  if (stored.includes(".")) {
    const [hashed, salt] = stored.split(".");
    const hashedBuf = Buffer.from(hashed, "hex");
    const suppliedBuf = (await scryptAsync(supplied, salt, 64)) as Buffer;
    return timingSafeEqual(hashedBuf, suppliedBuf);
  } else {
    // Temporary plain-text comparison for development
    return supplied === stored;
  }
}

export function setupAuth(app: Express) {
  if (process.env.NODE_ENV === "production" && !process.env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET must be set in production. Without it anyone could forge a login.");
  }
  const sessionSettings: session.SessionOptions = {
    secret: process.env.SESSION_SECRET || "lms-session-secret",
    resave: false,
    saveUninitialized: false,
    store: storage.sessionStore,
    cookie: {
      maxAge: 24 * 60 * 60 * 1000, // 24 hours
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax", // other sites cannot send requests as the signed-in user
    }
  };

  app.set("trust proxy", 1);
  app.use(session(sessionSettings));
  app.use(passport.initialize());
  app.use(passport.session());

  passport.use(
    new LocalStrategy(async (username, password, done) => {
      try {
        const user = await storage.getUserByUsername(username);
        done(null, user && (await comparePasswords(password, user.password)) ? user : false);
      } catch (error) {
        done(error);
      }
    }),
  );

  passport.serializeUser((user, done) => done(null, user.id));
  passport.deserializeUser(async (id: number, done) => {
    const user = await storage.getUser(id);
    done(null, user);
  });

  // Register endpoint with profile photo upload
  app.post("/api/register", upload.single('profilePhoto'), async (req, res, next) => {
    try {
      const { 
        username, 
        password, 
        firstName, 
        lastName, 
        email, 
        tenantId,
        mobileNumber,
        gender,
        dateOfBirth,
        educationLevel,
        schoolCollege,
        yearOfStudy
      } = req.body;
      
      // Check for required fields
      if (!username || !password || !firstName || !lastName || !email || 
          !mobileNumber || !dateOfBirth || !educationLevel || !schoolCollege || !yearOfStudy) {
        return res.status(400).send("Missing required fields");
      }
      
      const existingUser = await storage.getUserByUsername(username);
      if (existingUser) {
        return res.status(400).send("Username already exists");
      }

      // Check if this is the first user in the system
      const userCount = await storage.getUserCount();
      
      // The first user is the admin; everyone else signs up as a student, whatever the request asks for
      const userRole = userCount === 0 ? "admin" : "student";
      
      // Validate if tenant exists
      const tenant = await storage.getTenant(tenantId);
      if (!tenant) {
        return res.status(400).send("Invalid tenant ID");
      }

      // Get profile photo path if uploaded
      let profilePhotoPath = null;
      if (req.file) {
        // Store relative path from uploads directory
        profilePhotoPath = `profiles/${req.file.filename}`;
      }

      const user = await storage.createUser({
        username,
        password: await hashPassword(password), // Store hashed password for login
        firstName,
        lastName,
        email,
        mobileNumber,
        gender,
        dateOfBirth,
        profilePhoto: profilePhotoPath,
        educationLevel,
        schoolCollege,
        yearOfStudy,
        role: userRole,
        tenantId: parseInt(tenantId as string, 10)
      });

      // Don't send password to client
      const { password: _, ...userWithoutPassword } = user;

      req.login(user, (err) => {
        if (err) return next(err);
        res.status(201).json(userWithoutPassword);
      });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/login", limitLogin, (req, res, next) => {
    passport.authenticate("local", (error: unknown, user: SelectUser | false) => {
      if (error) return next(error);
      if (!user) return res.status(401).json({ message: "Invalid username or password. Please try again." });
      loginWorked(req);
      req.login(user, (loginError) => {
        if (loginError) return next(loginError);
        // Don't send password to client
        const { password, ...userWithoutPassword } = user;
        res.status(200).json(userWithoutPassword);
      });
    })(req, res, next);
  });

  app.post("/api/logout", (req, res, next) => {
    req.logout((err) => {
      if (err) return next(err);
      res.sendStatus(200);
    });
  });

  app.get("/api/user", (req, res) => {
    if (!req.isAuthenticated()) return res.sendStatus(401);
    // Don't send password to client
    const { password, ...userWithoutPassword } = req.user as SelectUser;
    res.json(userWithoutPassword);
  });

  // Update profile photo, own file or a ready-made avatar (self or admin)
  app.post("/api/users/:id/profile-photo", upload.single("profilePhoto"), async (req, res) => {
    try {
      if (!req.isAuthenticated()) {
        return res.status(401).json({ message: "Unauthorized" });
      }

      const userId = parseInt(req.params.id, 10);
      if (!Number.isFinite(userId)) {
        return res.status(400).json({ message: "Invalid user id" });
      }

      const actor = req.user as SelectUser;
      if (
        userId !== actor.id &&
        actor.role !== "admin" &&
        actor.role !== "superadmin"
      ) {
        return res.status(403).json({ message: "You can only update your own profile photo" });
      }

      const avatar = AVATARS.find((a) => a.id === req.body?.avatar);
      if (!req.file && !avatar) {
        return res.status(400).json({ message: "No photo uploaded. Use JPG or PNG under 2MB." });
      }

      const profilePhotoPath = req.file ? `profiles/${req.file.filename}` : avatarPath(avatar!.id);
      const updatedUser = await storage.updateUser(userId, {
        profilePhoto: profilePhotoPath,
      });

      if (!updatedUser) {
        return res.status(404).json({ message: "User not found" });
      }

      const { password: _, ...safeUser } = updatedUser;

      // Keep session user in sync when updating own photo
      if (userId === actor.id) {
        req.login(updatedUser, (err) => {
          if (err) {
            return res.status(500).json({ message: "Photo saved but session refresh failed" });
          }
          return res.json(safeUser);
        });
        return;
      }

      res.json(safeUser);
    } catch (error) {
      console.error("Failed to update profile photo:", error);
      res.status(500).json({ message: "Failed to update profile photo" });
    }
  });
}
