import { Router } from 'express'
import { partnerController } from '../controllers/partner.controller'
import { authenticate } from '../../..//middlewares/authenticate.middleware'
import { authorize } from '../../../middlewares/authorize.middleware'


const router = Router()
router.use(authenticate)

router.get("/", authorize("admin"), partnerController.getPartners.bind(partnerController))
// Búsqueda para recepción. Debe ir ANTES de "/:id" para que "search" no se tome como id
router.get("/search", authorize("admin", "employee"), partnerController.searchPartners.bind(partnerController))
router.get("/:id", authorize("admin"), partnerController.getPartnerById.bind(partnerController))
router.post("/", authorize("admin"),partnerController.createPartner.bind(partnerController))
// Socio nuevo + su primera membresía en una sola operación
router.post("/with-membership", authorize("admin","employee"), partnerController.createPartnerWithMembership.bind(partnerController))
router.patch("/:id/activate", authorize("admin"), partnerController.activePartner.bind(partnerController))
router.patch("/:id/deactivate", authorize("admin"), partnerController.desactivePartner.bind(partnerController))

router.patch("/:id", authorize("admin"), partnerController.updatePartner.bind(partnerController))
router.delete("/:id", authorize("admin"), partnerController.deletePartner.bind(partnerController))


export default router