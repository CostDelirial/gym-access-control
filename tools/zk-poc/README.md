# Prueba de concepto: ZKTeco F22

Script para comprobar si el F22 (firmware 8.0.4.3) permite lo que necesita el sistema del gimnasio,
antes de desarrollar la integración.

## Requisitos

- Una PC en la **misma red** que el F22.
- Python 3.9 o superior.
- La IP del equipo: en el F22, *Menú → Comunicación → Ethernet*.
- La comm key, si tiene una: *Menú → Comunicación → Conexión PC*. Si no tiene, es `0`.

```bash
cd tools/zk-poc
py -m venv .venv
.venv\Scripts\activate          # Windows  (en Linux/Mac: source .venv/bin/activate)
pip install -r requirements.txt
```

## Uso

Ejecuta los pasos en orden; cada uno es más invasivo que el anterior:

```bash
# 1) Solo lectura: no modifica nada
py zk_poc.py --ip 192.168.1.201

# 2) Crea UN usuario de prueba (user_id 990001), registra su huella, la baja y la vuelve a subir,
#    escucha accesos 30 segundos y al final borra el usuario de prueba
py zk_poc.py --ip 192.168.1.201 --write --live 30

# 3) Además prueba la apertura remota del relé (abre el torniquete 1 segundo)
py zk_poc.py --ip 192.168.1.201 --write --live 30 --unlock 1
```

Opciones útiles:

| Opción | Para qué |
|---|---|
| `--password 1234` | Si el equipo tiene comm key |
| `--udp` | Si no conecta por TCP |
| `--no-ping` | Si la red bloquea el ping |
| `--enroll remote` | Probar el registro de huella iniciado desde el software, en lugar de hacerlo desde el menú del equipo |
| `--test-user-id 990002` | Si el ID 990001 ya existe |

## Qué hace y qué NO hace

- **Nunca** borra otros usuarios, huellas ni registros de asistencia.
- Sin `--write` solo lee.
- El usuario de prueba se borra al final, salvo que pases `--keep-user`.
- El relé solo se activa con `--unlock`.

Al terminar imprime un resumen y lo guarda en `reports/poc-FECHA.json`. **Envía ese archivo**: con él se decide la arquitectura.
La carpeta `reports/` está en `.gitignore`: si usas `--keep-template` guarda una huella, que es un dato biométrico.

## Cómo interpretar el resultado

| Paso | Si sale OK | Si falla |
|---|---|---|
| Conexión e información | pyzk funciona con este firmware | Probar `--udp`, la comm key, o valorar ADMS |
| Descargar y subir huella | Se puede dar de baja y de alta a un socio sin que vuelva a registrar el dedo | Cada renovación exigiría registrar la huella otra vez |
| Eventos en tiempo real | El front puede mostrar cada entrada al instante (Socket.IO) | Habría que leer los registros cada pocos segundos |
| Abrir relé | El backend puede abrir el torniquete de forma manual | Solo el equipo abre (suficiente para el diseño recomendado) |

Revisa también en el menú del F22 si existe *Comunicación → Configuración de servidor en la nube* (ADMS).
Si existe, el equipo puede conectarse solo al backend aunque este esté en internet.
