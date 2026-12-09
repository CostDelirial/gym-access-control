import { Router } from "express";
import mongoose from "mongoose"

import userRoutes from "../modules/users/routes/user.routes"
import authRoutes from "../modules/auth/routes/auth.routes"
import partnerRoutes from "../modules/partner/routes/partner.router"
import membershipRoutes from "../modules/membership/routes/membership.routes"
import attendanceRoutes from "../modules/attendance/routes/attendance.routes"
import dashboardRoutes from "../modules/dashboard/routes/dashboard.routes"
import auditRoutes from "../modules/audit/routes/audit.routes"

const router = Router()

//server arriva
router.get("/health/live", (_req, res) => {
    res.status(200).json({
        success: true,
        status: "Funcionando"
    })
})

//Preparacion
router.get("/health/ready", (_req, res) => {
    const isDatabaseConnected = mongoose.connection.readyState === 1

    if(!isDatabaseConnected){
        return res.status(503).json({
            success: false,
            status: "not ready",
            database: "desconectado"
        })
    }
    return res.status(200).json({
        success: true,
        status: "ready",
        database: "conectado DB"
    })
})


router.use("/auth", authRoutes)
router.use("/users", userRoutes)
router.use("/partners", partnerRoutes)
router.use("/memberships", membershipRoutes)
router.use("/attendance", attendanceRoutes)
router.use("/dashboard", dashboardRoutes)
router.use("/audit", auditRoutes)

export default router;
