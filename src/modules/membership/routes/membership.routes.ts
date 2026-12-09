import { Router } from "express"
import { authenticate } from "../../../middlewares/authenticate.middleware"
import { authorize } from "../../../middlewares/authorize.middleware"
import { membershipController } from "../controllers/membership.controller"

const router = Router()

router.use(authenticate)

router.post("/",authorize("admin"), membershipController.createMembership.bind(membershipController))
router.get("/",authorize("admin"), membershipController.getAll.bind(membershipController))
////////////////////// Recepción (employee) también consulta si un socio puede entrar
router.get("/partner/:partnerId/access",authorize("admin","employee"), membershipController.getAccessStatus.bind(membershipController) )
router.get("/partner/:partnerId",authorize("admin"), membershipController.getByPartnerId.bind(membershipController) )
router.get("/:membershipId",authorize("admin"), membershipController.getMemberships.bind(membershipController) )
router.patch("/:membershipId/cancel",authorize("admin"),membershipController.cancelMembership.bind(membershipController) )


export default router