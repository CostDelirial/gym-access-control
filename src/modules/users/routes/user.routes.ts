import  { Router } from "express"
import { userController } from "../controllers/user.controller"

import { authenticate } from "../../../middlewares/authenticate.middleware"
import { authorize } from "../../../middlewares/authorize.middleware"
import { createRateLimiter } from "../../../middlewares/rate-limit.middleware"
import { uploadPhoto } from "../../../middlewares/upload-photo.middleware"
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
// Aceptan JSON, o multipart/form-data con una foto opcional en el campo "photo"
router.patch("/me", profileRateLimiter, uploadPhoto, (req,res,next)=> userController.updateMyProfile(req,res,next))
router.get("/me/photo", userController.getMyPhoto)
router.delete("/me/photo", userController.removeMyPhoto)
//////////////////////////////////////////////////////////////////
router.get("/", authorize("admin"), (req,res,next) => userController.getUsers(req,res,next))
router.get("/:id",authorize("admin"), (req,res,next) => userController.getUserById(req,res,next))
router.get("/:id/photo", authorize("admin"), userController.getUserPhoto)
// authorize va ANTES de uploadPhoto: no se recibe ningún archivo de quien no tiene permiso
router.post("/",authorize("admin","employee"), uploadPhoto, (req,res,next) => userController.createUser(req,res,next))
router.patch("/:id",authorize("admin"), uploadPhoto, (req,res,next) => userController.updateUser(req,res,next))
router.delete("/:id/photo", authorize("admin"), userController.removeUserPhoto)

export default router