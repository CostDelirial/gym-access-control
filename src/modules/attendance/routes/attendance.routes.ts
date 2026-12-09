import { Router } from "express"
import { authenticate } from "../../../middlewares/authenticate.middleware"
import { authorize } from "../../../middlewares/authorize.middleware"
import { attendanceController } from "../controllers/attendance.controller"

const router = Router()

router.use(authenticate)

// Recepción (employee) registra y consulta entradas
router.post("/", authorize("admin", "employee"), attendanceController.checkIn.bind(attendanceController))
router.get("/", authorize("admin", "employee"), attendanceController.getAll.bind(attendanceController))

export default router
