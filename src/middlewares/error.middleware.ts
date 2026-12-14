import { Request, Response, NextFunction } from "express"
import { ZodError } from "zod"
import mongoose from "mongoose"
import { AppError } from "../shared/errors/app-error"
import { logger } from "../shared/utils/logger"

export const errorMiddleware = ( error: unknown, req: Request, res: Response, next: NextFunction):void => {
    if(res.headersSent){
        next(error)
        return
    }

    let statusCode = 500
    let message = "Error interno del servidor"
    let errors: { field: string; message: string }[] | undefined

    // Errores de express.json (body-parser): JSON malformado o cuerpo demasiado grande
    const bodyError = typeof error === "object" && error !== null && "type" in error ? (error as { type: unknown }).type : undefined

    if(bodyError === "entity.parse.failed") {
        statusCode = 400
        message = "El cuerpo de la petición no es un JSON válido"
    } else if(bodyError === "entity.too.large") {
        statusCode = 413
        message = "El cuerpo de la petición es demasiado grande"
    } else if(error instanceof AppError) {
        statusCode = error.statusCode
        message = error.message
    } else if (error instanceof ZodError){
        statusCode = 400
        message = "Error de validación"
        // Indica al cliente qué campo falló y por qué
        errors = error.issues.map((issue) => ({
            field: issue.path.join("."),
            message: issue.message
        }))
    }else if(error instanceof mongoose.Error.CastError){
        statusCode = 400
        message = "Identificación no válida"
    } else if(error instanceof mongoose.Error.ValidationError) {
        statusCode = 400
        message = "Error de validación en base de datos" 
    } else if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
        statusCode = 409
        message = "El registro ya existe" 
    }

    logger.error({
        err: error,
        method: req.method,
        path: req.originalUrl,
        statusCode
    },
    "error en la petición"
    )
    res.status(statusCode).json({
        success: false,
        message,
        ...(errors && { errors })
    })
}