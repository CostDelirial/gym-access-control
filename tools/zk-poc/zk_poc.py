#!/usr/bin/env python3
"""
Prueba de concepto: ZKTeco F22 + pyzk.

Comprueba, paso a paso, si el equipo permite lo que necesita el sistema del gimnasio:
leer información, gestionar usuarios, bajar/subir huellas, eventos en tiempo real
y abrir el relé del torniquete.

SEGURIDAD
- Por defecto SOLO LEE. Nada se escribe en el equipo sin --write.
- Con --write solo se crea/borra UN usuario de prueba (que no debe existir antes).
- Nunca borra otros usuarios, huellas ni registros de asistencia.
- El relé solo se activa si se pasa --unlock explícitamente.

Uso rápido:
    py zk_poc.py --ip 192.168.1.201                       # solo lectura
    py zk_poc.py --ip 192.168.1.201 --write --live 30     # prueba completa
    py zk_poc.py --ip 192.168.1.201 --write --live 30 --unlock 1
"""

from __future__ import annotations

import argparse
import json
import sys
import time
import traceback
from dataclasses import dataclass, asdict
from datetime import datetime
from pathlib import Path

try:
    from zk import ZK, const
    from zk.finger import Finger
    from zk.exception import ZKError, ZKNetworkError
except ImportError:
    print("Falta la librería pyzk. Instálala con:  py -m pip install -r requirements.txt")
    sys.exit(2)


REPORTS_DIR = Path(__file__).parent / "reports"


# --------------------------------------------------------------------------- resultados

@dataclass
class Result:
    step: str
    status: str  # OK | FALLO | OMITIDO | AVISO
    detail: str = ""


results: list[Result] = []


def record(step: str, status: str, detail: str = "") -> None:
    results.append(Result(step, status, detail))
    icon = {"OK": "[ OK ]", "FALLO": "[FALLO]", "OMITIDO": "[ -- ]", "AVISO": "[ !! ]"}[status]
    print(f"{icon} {step}" + (f": {detail}" if detail else ""))


def run_step(step: str, fn, *, required: bool = False):
    """Ejecuta un paso; registra OK/FALLO. Si es obligatorio y falla, aborta."""
    try:
        value = fn()
        return True, value
    except Exception as error:  # noqa: BLE001 - queremos registrar cualquier fallo del equipo
        record(step, "FALLO", f"{type(error).__name__}: {error}")
        if required:
            raise
        return False, None


def section(title: str) -> None:
    print(f"\n=== {title} " + "=" * max(0, 60 - len(title)))


# --------------------------------------------------------------------------- pasos

def step_info(conn) -> None:
    section("1. Información del equipo (solo lectura)")
    for label, getter in [
        ("Firmware", conn.get_firmware_version),
        ("Número de serie", conn.get_serialnumber),
        ("Plataforma", conn.get_platform),
        ("Nombre del equipo", conn.get_device_name),
        ("MAC", conn.get_mac),
        ("Versión de algoritmo de huella", conn.get_fp_version),
        ("Hora del equipo", conn.get_time),
    ]:
        ok, value = run_step(label, getter)
        if ok:
            record(label, "OK", str(value))

    ok, _ = run_step("Capacidad y uso", conn.read_sizes)
    if ok:
        record(
            "Capacidad y uso",
            "OK",
            f"usuarios {conn.users}/{conn.users_cap}, huellas {conn.fingers}/{conn.fingers_cap}, "
            f"registros {conn.records}/{conn.rec_cap}",
        )


def step_list(conn) -> list:
    section("2. Usuarios y huellas registrados (solo lectura)")
    ok, users = run_step("Listar usuarios", conn.get_users)
    if not ok:
        return []
    record("Listar usuarios", "OK", f"{len(users)} usuarios")
    for user in users[:10]:
        state = "DESACTIVADO" if user.is_disabled() else "activo"
        print(f"       uid={user.uid:<5} user_id={user.user_id!s:<10} privilegio={user.privilege:<3} {state:<11} {user.name}")
    if len(users) > 10:
        print(f"       ... y {len(users) - 10} más")

    disabled = [u for u in users if u.is_disabled()]
    if disabled:
        record("Usuarios con bit 'desactivado'", "AVISO",
               f"{len(disabled)} usuario(s) desactivados desde el equipo: el F22 sí maneja ese estado")

    ok, templates = run_step("Listar huellas", conn.get_templates)
    if ok:
        record("Listar huellas", "OK", f"{len(templates)} plantillas")
    return users


def step_write(conn, args, users) -> dict | None:
    """Crea el usuario de prueba y verifica ida y vuelta de su huella. Devuelve el usuario creado."""
    section("3. Usuario de prueba (escritura)")

    if any(str(u.user_id) == args.test_user_id for u in users):
        record("Crear usuario de prueba", "FALLO",
               f"ya existe un usuario con user_id={args.test_user_id}; usa --test-user-id con otro valor")
        return None

    uid = max([u.uid for u in users], default=0) + 1
    if uid > 65535:
        record("Crear usuario de prueba", "FALLO", "no hay uid libre")
        return None

    created = {"uid": uid, "user_id": args.test_user_id}

    conn.disable_device()  # recomendado por el fabricante mientras se modifica
    try:
        ok, _ = run_step("Crear usuario de prueba", lambda: conn.set_user(
            uid=uid, name="PRUEBA POC", privilege=const.USER_DEFAULT, password="", group_id="", user_id=args.test_user_id,
        ))
        if not ok:
            return None
        exists = any(u.uid == uid for u in conn.get_users())
        record("Crear usuario de prueba", "OK" if exists else "FALLO",
               f"uid={uid}, user_id={args.test_user_id}" if exists else "el equipo no lo devolvió al listar")
        if not exists:
            return created
    finally:
        conn.enable_device()

    # --- registro de huella ------------------------------------------------------
    section("4. Registro de huella")
    if args.enroll == "remote":
        print("   Registro remoto: pon el MISMO dedo en el lector cuando el equipo lo pida (normalmente 3 veces).")
        ok, enrolled = run_step("Registro remoto (enroll_user)",
                                lambda: conn.enroll_user(uid=uid, temp_id=0, user_id=args.test_user_id))
        if ok:
            record("Registro remoto (enroll_user)", "OK" if enrolled else "FALLO",
                   "" if enrolled else "el equipo no confirmó el registro (conocido en algunos ZK8 por TCP)")
    elif args.enroll == "manual":
        print(f"   En el F22: Menú > Usuarios > busca el ID {args.test_user_id} > Huella, y registra un dedo.")
        input("   Cuando termines, presiona Enter aquí... ")
    else:
        record("Registro de huella", "OMITIDO", "--enroll skip")
        return created

    ok, finger = run_step("Descargar huella", lambda: conn.get_user_template(uid=uid, temp_id=0))
    if not ok:
        return created
    if not isinstance(finger, Finger):
        record("Descargar huella", "FALLO", "el usuario no tiene huella en el dedo 0 (¿se registró?)")
        return created
    record("Descargar huella", "OK", f"{finger.size} bytes")
    created["has_finger"] = True

    # --- ida y vuelta: borrar usuario y volver a subirlo con su huella ------------
    section("5. Baja y alta con la huella guardada (clave para renovaciones)")
    backup = finger.json_pack()
    if args.keep_template:
        REPORTS_DIR.mkdir(exist_ok=True)
        path = REPORTS_DIR / f"template-{args.test_user_id}.json"
        path.write_text(json.dumps(backup), encoding="utf-8")
        record("Guardar respaldo de la huella", "AVISO", f"{path} (dato biométrico: bórralo al terminar)")

    conn.disable_device()
    try:
        ok, _ = run_step("Borrar usuario de prueba", lambda: conn.delete_user(uid=uid))
        gone = ok and not any(u.uid == uid for u in conn.get_users())
        if ok:
            record("Borrar usuario de prueba", "OK" if gone else "FALLO", "" if gone else "sigue apareciendo")

        ok, _ = run_step("Volver a crear usuario", lambda: conn.set_user(
            uid=uid, name="PRUEBA POC", privilege=const.USER_DEFAULT, password="", group_id="", user_id=args.test_user_id,
        ))
        if not ok:
            return created
        user = next((u for u in conn.get_users() if u.uid == uid), None)
        if user is None:
            record("Volver a crear usuario", "FALLO", "no aparece al listar")
            return created
        record("Volver a crear usuario", "OK")

        restored = Finger.json_unpack(backup)
        ok, _ = run_step("Subir huella guardada", lambda: conn.save_user_template(user, [restored]))
        if not ok:
            return created
        conn.refresh_data()
        check = conn.get_user_template(uid=uid, temp_id=0)
        same = isinstance(check, Finger) and check.template == restored.template
        record("Subir huella guardada", "OK" if same else "FALLO",
               "la huella en el equipo es idéntica al respaldo" if same else "no coincide o no se guardó")
    finally:
        conn.enable_device()

    # --- desactivar sin borrar ---------------------------------------------------
    record("Desactivar sin borrar", "AVISO",
           "pyzk no permite fijar el bit 'desactivado' (set_user lo convierte a usuario normal); "
           "el diseño debe dar de baja borrando y re-subiendo la huella (paso 5)")
    return created


def step_live(conn, args) -> None:
    section(f"6. Eventos en tiempo real ({args.live} s)")
    print("   Pon el dedo en el lector (usuario de prueba o cualquier socio). También prueba un dedo NO registrado.")
    events = 0
    deadline = time.monotonic() + args.live
    try:
        for attendance in conn.live_capture(new_timeout=2):
            if time.monotonic() >= deadline:
                conn.end_live_capture = True
            if attendance is None:
                continue
            events += 1
            print(f"   -> user_id={attendance.user_id} hora={attendance.timestamp} status={attendance.status} punch={attendance.punch}")
    except KeyboardInterrupt:
        conn.end_live_capture = True
    if events:
        record("Eventos en tiempo real", "OK", f"{events} evento(s) recibido(s)")
    else:
        record("Eventos en tiempo real", "AVISO", "no llegó ningún evento: ¿se puso el dedo? (un dedo no registrado no genera evento)")


def step_unlock(conn, args) -> None:
    section("7. Apertura remota del relé")
    print(f"   ATENCIÓN: se activará el relé {args.unlock} s (el torniquete/puerta se liberará).")
    ok, _ = run_step("Abrir relé (unlock)", lambda: conn.unlock(time=args.unlock))
    if ok:
        answer = input("   ¿Se escuchó el relé o se liberó el torniquete? [s/n] ").strip().lower()
        record("Abrir relé (unlock)", "OK" if answer.startswith("s") else "FALLO",
               "confirmado por el operador" if answer.startswith("s") else "el comando respondió pero no se observó apertura")


def cleanup(conn, created: dict | None, args) -> None:
    if not created or args.keep_user:
        if created and args.keep_user:
            record("Limpieza", "AVISO", f"se conserva el usuario de prueba uid={created['uid']} (--keep-user)")
        return
    section("Limpieza")
    try:
        conn.enable_device()
        if any(u.uid == created["uid"] for u in conn.get_users()):
            conn.delete_user(uid=created["uid"])
        record("Borrar usuario de prueba", "OK", f"uid={created['uid']}")
    except Exception as error:  # noqa: BLE001
        record("Borrar usuario de prueba", "FALLO",
               f"{error}. Bórralo a mano en el equipo: user_id={created['user_id']}")


# --------------------------------------------------------------------------- main

def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Prueba de concepto ZKTeco F22 con pyzk")
    parser.add_argument("--ip", required=True, help="IP del F22")
    parser.add_argument("--port", type=int, default=4370)
    parser.add_argument("--password", type=int, default=0, help="Comm key del equipo (0 si no tiene)")
    parser.add_argument("--timeout", type=int, default=10)
    parser.add_argument("--udp", action="store_true", help="Forzar UDP (si TCP no conecta)")
    parser.add_argument("--no-ping", action="store_true", help="No hacer ping antes de conectar")
    parser.add_argument("--write", action="store_true", help="Permite crear/borrar el usuario de prueba")
    parser.add_argument("--test-user-id", default="990001", help="user_id del usuario de prueba (no debe existir)")
    parser.add_argument("--enroll", choices=["manual", "remote", "skip"], default="manual",
                        help="Cómo registrar la huella de prueba (default: manual en el equipo)")
    parser.add_argument("--live", type=int, default=0, metavar="SEG", help="Escuchar eventos en tiempo real N segundos")
    parser.add_argument("--unlock", type=int, default=0, metavar="SEG", help="Activar el relé N segundos (abre el torniquete)")
    parser.add_argument("--keep-user", action="store_true", help="No borrar el usuario de prueba al final")
    parser.add_argument("--keep-template", action="store_true", help="Guardar respaldo de la huella en reports/")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    print(f"Conectando a {args.ip}:{args.port} ({'UDP' if args.udp else 'TCP'})...")
    zk = ZK(args.ip, port=args.port, timeout=args.timeout, password=args.password,
            force_udp=args.udp, ommit_ping=args.no_ping)

    conn = None
    created = None
    try:
        try:
            conn = zk.connect()
        except ZKNetworkError as error:
            record("Conexión", "FALLO", f"{error}. ¿IP correcta? ¿misma red? Prueba --no-ping o --udp")
            return finish(args, 1)
        except ZKError as error:
            hint = " (¿comm key incorrecta? usa --password)" if "Unauth" in str(error) else " (prueba --udp)"
            record("Conexión", "FALLO", f"{error}{hint}")
            return finish(args, 1)
        record("Conexión", "OK", "UDP" if args.udp else "TCP")

        step_info(conn)
        users = step_list(conn)

        if args.write:
            created = step_write(conn, args, users)
        else:
            record("Pruebas de escritura", "OMITIDO", "usa --write para crear el usuario de prueba")

        if args.live > 0:
            step_live(conn, args)
        if args.unlock > 0:
            step_unlock(conn, args)
    except KeyboardInterrupt:
        print("\nInterrumpido por el usuario.")
    except Exception:  # noqa: BLE001
        traceback.print_exc()
        record("Ejecución", "FALLO", "error inesperado (ver traza arriba)")
    finally:
        if conn is not None:
            cleanup(conn, created, args)
            try:
                conn.enable_device()
                conn.disconnect()
            except Exception:  # noqa: BLE001
                pass

    return finish(args, 0)


def finish(args, code: int) -> int:
    section("Resumen")
    for r in results:
        print(f"  {r.status:<8} {r.step}" + (f" - {r.detail}" if r.detail else ""))

    REPORTS_DIR.mkdir(exist_ok=True)
    path = REPORTS_DIR / f"poc-{datetime.now():%Y%m%d-%H%M%S}.json"
    safe_args = {k: v for k, v in vars(args).items() if k != "password"}
    path.write_text(json.dumps({"args": safe_args, "results": [asdict(r) for r in results]},
                               ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    print(f"\nReporte guardado en {path}")

    if code == 0 and any(r.status == "FALLO" for r in results):
        code = 1
    return code


if __name__ == "__main__":
    sys.exit(main())
