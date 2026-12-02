import { Router } from 'express'
import { partnerController } from '../controllers/partner.controller'
import { authenticate } from '../../..//middlewares/authenticate.middleware'
import { authorize } from '../../../middlewares/authorize.middleware'


const router = Router()
router.use(authenticate)

router.get("/", authorize("admin"), partnerController.getPartners.bind(partnerController))
//router.get("/:id", authorize("admin"), partnerController.getPartnerByuId.bind(partnerController))
router.post("/", authorize("admin"),partnerController.createPartner.bind(partnerController))
router.patch("/:id/activate",authenticate, authorize("admin"), partnerController.activePartner.bind(partnerController))
router.patch("/:id/desactivate",authenticate, authorize("admin"), partnerController.desactivePartner.bind(partnerController))

router.patch("/:id", authorize("admin"), partnerController.updatePartner.bind(partnerController))


export default router