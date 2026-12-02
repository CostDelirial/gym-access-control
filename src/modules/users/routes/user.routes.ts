import  { Router } from "express"
import { userController } from "../controllers/user.controller"

import { authenticate } from "../../../middlewares/authenticate.middleware"
import { authorize } from "../../../middlewares/authorize.middleware"


const router = Router()

router.use(authenticate)

/////////////////////////////////ME///////////////////////////////
router.get("/me",(req, res, next) => userController.getMyProfile(req,res,next))
router.patch("/me",(req,res,next)=> userController.updateMyProfile(req,res,next))
//////////////////////////////////////////////////////////////////
router.get("/", authorize("admin"), (req,res,next) => userController.getUsers(req,res,next))
router.get("/:id",authorize("admin"), (req,res,next) => userController.getUserById(req,res,next))
router.post("/",authenticate,authorize("admin","employee"), (req,res,next) => userController.createUser(req,res,next))
router.patch("/:id",authorize("admin"), (req,res,next) => userController.updateUser(req,res,next))

export default router