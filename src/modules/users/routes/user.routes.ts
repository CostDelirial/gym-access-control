import  { Router } from "express"
import { userController } from "../controllers/user.controller"

import { authenticate } from "../../../middlewares/authenticate.middleware"
import { authorize } from "../../../middlewares/authorize.middleware"
import { createRateLimiter } from "../../../middlewares/rate-limit.middleware"
import { AuthenticatedRequest } from "../../auth/interfaces/auth-request.interface"


const router = Router()

// Con un token robado se podría adivinar la contraseña actual en PATCH /me: 5 fallos por usuario cada 15 min
export const profileRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 5,
    message: "Demasiados intentos, espera unos minutos",
    key: (req) => (req as AuthenticatedRequest).user?.id ?? req.ip ?? "unknown",
    countFailuresOnly: true,
})

router.use(authenticate)

/////////////////////////////////ME///////////////////////////////
router.get("/me",(req, res, next) => userController.getMyProfile(req,res,next))
router.patch("/me", profileRateLimiter, (req,res,next)=> userController.updateMyProfile(req,res,next))
//////////////////////////////////////////////////////////////////
router.get("/", authorize("admin"), (req,res,next) => userController.getUsers(req,res,next))
router.get("/:id",authorize("admin"), (req,res,next) => userController.getUserById(req,res,next))
router.post("/",authorize("admin","employee"), (req,res,next) => userController.createUser(req,res,next))
router.patch("/:id",authorize("admin"), (req,res,next) => userController.updateUser(req,res,next))

export default router