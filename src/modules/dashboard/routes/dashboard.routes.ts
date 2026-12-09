import { Router } from "express"
import { authenticate } from "../../../middlewares/authenticate.middleware"
import { authorize } from "../../../middlewares/authorize.middleware"
import { dashboardController } from "../controllers/dashboard.controller"

const router = Router()

router.use(authenticate)

// Incluye ingresos: solo admin
router.get("/summary", authorize("admin"), dashboardController.getSummary.bind(dashboardController))

export default router
