// Lo ejecuta la imagen oficial de mongo SOLO en el primer arranque (volumen vacío).
// Crea el usuario de la API con el mínimo privilegio: leer y escribir en su base, nada más.
const dbName = process.env.MONGO_APP_DATABASE || "gymMongo"
const user = process.env.MONGO_APP_USERNAME
const pwd = process.env.MONGO_APP_PASSWORD

if (!user || !pwd) {
    throw new Error("Faltan MONGO_APP_USERNAME / MONGO_APP_PASSWORD")
}

db.getSiblingDB(dbName).createUser({
    user,
    pwd,
    roles: [{ role: "readWrite", db: dbName }],
})

print(`Usuario de la API "${user}" creado con readWrite sobre "${dbName}"`)
