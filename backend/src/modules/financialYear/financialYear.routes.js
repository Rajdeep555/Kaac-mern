import { Router } from "express";

import {
    getActiveConfig,
    saveConfig,
    getHistory,
} from "./financialYear.controller.js";

import {
    authMiddleware,
} from "../../middlewares/auth.middleware.js";

import authorize from "../../middlewares/role.middleware.js";

const router = Router();


// All routes require authentication
router.use(authMiddleware);


// Admin and Cashier
router.get(
    "/active",
    authorize("ADMIN", "CASHIER"),
    getActiveConfig
);


// Admin only
router.put(
    "/config",
    authorize("ADMIN"),
    saveConfig
);


// Admin only
router.get(
    "/history",
    authorize("ADMIN"),
    getHistory
);


export default router;