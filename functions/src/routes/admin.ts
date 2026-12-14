import {Router} from "express";
import {getStaffDirectory} from "../controllers/admin";
import {asyncHandler, requireAuth, requireRole} from "../middlewares";

export const adminRouter = Router();

adminRouter.get(
  "/staff",
  requireAuth,
  requireRole("admin"),
  asyncHandler(getStaffDirectory)
);
