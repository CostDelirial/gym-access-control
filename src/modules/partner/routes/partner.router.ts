import { Router } from 'express'
import { partnerController } from '../controllers/partner.controller'
import { authenticate } from '../../../middlewares/authenticate.middleware'
import { authorize } from '../../../middlewares/authorize.middleware'
import { uploadPhoto } from '../../../middlewares/upload-photo.middleware'

const router = Router()
router.use(authenticate)

router.get("/", authorize("admin"), partnerController.getPartners.bind(partnerController))
// Búsqueda para recepción. Debe ir ANTES de "/:id" para que "search" no se tome como id
router.get("/search", authorize("admin", "employee"), partnerController.searchPartners.bind(partnerController))
router.get("/:id", authorize("admin"), partnerController.getPartnerById.bind(partnerController))
// Recepción ve la foto para identificar al socio al registrar su entrada
router.get("/:id/photo", authorize("admin", "employee"), partnerController.getPhoto.bind(partnerController))

// Aceptan JSON, o multipart/form-data con una foto opcional en el campo "photo".
// authorize va ANTES de uploadPhoto: no se recibe ni procesa ningún archivo de quien no tiene permiso
router.post("/", authorize("admin"), uploadPhoto, partnerController.createPartner.bind(partnerController))
// Socio nuevo + su primera membresía en una sola operación
router.post("/with-membership", authorize("admin","employee"), uploadPhoto, partnerController.createPartnerWithMembership.bind(partnerController))

router.patch("/:id/activate", authorize("admin"), partnerController.activePartner.bind(partnerController))
router.patch("/:id/deactivate", authorize("admin"), partnerController.desactivePartner.bind(partnerController))

router.patch("/:id", authorize("admin"), uploadPhoto, partnerController.updatePartner.bind(partnerController))
router.delete("/:id/photo", authorize("admin"), partnerController.removePhoto.bind(partnerController))
router.delete("/:id", authorize("admin"), partnerController.deletePartner.bind(partnerController))

export default router
