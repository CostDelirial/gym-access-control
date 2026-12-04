import { Router } from "express"
import { authenticate } from "../../../middlewares/authenticate.middleware"
import { authorize } from "../../../middlewares/authorize.middleware"
import { membershipController } from "../controllers/membership.controller"

const router = Router()

router.use(authenticate)

router.post("/",authorize("admin"), membershipController.createMembership.bind(membershipController))

export default router