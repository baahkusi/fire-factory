import {Router} from "express";
import {getSession, patchSession} from "../controllers/session";
import {asyncHandler, requireAuth} from "../middlewares";

export const sessionRouter = Router();

sessionRouter.get("/session", requireAuth, asyncHandler(getSession));
sessionRouter.patch("/session", requireAuth, asyncHandler(patchSession));
