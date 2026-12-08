import { Request, Response, NextFunction } from "express"
import { userService } from "../services/user.service"

import { createUserSchema, updateMyProfileSchema, updateUserSchema, userIdSchema} from "../validators/user.validator"
import { AuthenticatedRequest } from "../../auth/interfaces/auth-request.interface"
import { AppError } from "../../../shared/errors/app-error"
class UserController {

    //////////////////////////////////////////ME//////////////////////////////
    async getMyProfile(req: Request, res: Response, next: NextFunction): Promise<void>{
        try {
            const authenticatedReq = req as AuthenticatedRequest
            const user = await userService.getMyProfile(authenticatedReq.user!.id)
            res.status(200).json({
                success: true,
                data: user
            })
        } catch(error){
            next(error)
        }
    }
    //////////////////////////////////////////////////////////////////////////
    async updateMyProfile(req: Request, res: Response, next: NextFunction):Promise<void> {
        try {
            const authenticatedReq = req as AuthenticatedRequest
            // El esquema es .strict(): rechaza role/status y cualquier campo no permitido
            const data = updateMyProfileSchema.parse(req.body)
            const user = await userService.updateMyProfile(
                authenticatedReq.user!.id,
                data
            )
            res.status(200).json({
                success: true,
                data: user,
            })

        }catch(error){
            next(error)
        }
    }
    /////////////////////////////////////////////////////////////////////////
    createUser = async ( req: Request, res: Response, next: NextFunction) => {
        try {
            const data = createUserSchema.parse(req.body)
            const requester = (req as AuthenticatedRequest).user!
            // Un empleado solo puede crear usuarios básicos: nunca otro empleado ni un admin
            if(requester.role !== "admin" && data.role !== "user"){
                throw new AppError("No tienes permisos para asignar ese rol", 403)
            }
            const user =  await userService.createUser(data)

            res.status(201).json({
                success: true,
                message: "User creado",
                data: user
            });


        }catch(error){
            next(error)
        }
    }
    //////////////////////////////////////////////////////////////////////////
    getUsers = async (_req: Request, res: Response, next: NextFunction) => {
        try {
            const users = await userService.getUsers()
            res.status(200).json({
                success: true,
                data: users
            })
        } catch(error){
            next(error)
        }
    }
    //////////////////////////////////////////////////////////////////////////
    getUserById = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const { id } =  userIdSchema.parse(req.params)
            const user = await userService.getUserById(id)

            res.status(200).json({
                success: true,
                data: user
            })

        } catch(error){
            next(error)
        }
    }
    //////////////////////////////////////////////////////////////////////////
    updateUser = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const { id } = userIdSchema.parse(req.params)
            const data  = updateUserSchema.parse(req.body)
            const user = await userService.updateUser(id,data)

            res.status(200).json({
                success: true,
                message: "El usuario se actualizo correctamente",
                data: user
            })

        } catch(error){
            next(error)
        }
    }

}

export const userController = new UserController()

