import { Router } from "express"
import { authenticate } from "../../../middlewares/authenticate.middleware"
import { authorize } from "../../../middlewares/authorize.middleware"
import { auditController } from "../controllers/audit.controller"

const router = Router()

// Toda la bitácora es solo para administradores y de solo lectura (no hay POST/PATCH/DELETE)
router.use(authenticate, authorize("admin"))

router.get("/", auditController.getAll.bind(auditController))
router.get("/catalog", auditController.getCatalog.bind(auditController))
router.get("/:id", auditController.getById.bind(auditController))

export default router
