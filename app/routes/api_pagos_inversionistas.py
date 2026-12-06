import io
from datetime import datetime
import pandas as pd
from flask import Blueprint, jsonify, request, send_file
from app.database import get_db_connection, now_colombia

api_pagos_inv_bp = Blueprint("api_pagos_inversionistas", __name__)


def _rangos(req):
  hoy = now_colombia().strftime("%Y-%m-%d")
  inicio = (req.args.get("inicio") or "").strip() or hoy[:8] + "01"
  fin = (req.args.get("fin") or "").strip() or hoy
  return inicio, fin


def _consultar_pagos_inversionistas(inicio, fin, inv_id=""):
  conn = get_db_connection()
  try:
    where = ["t.fecha_dia BETWEEN ? AND ?", "t.tipo_servicio LIKE 'Prod:%'"]
    params = [inicio, fin]
    if inv_id:
      where.append("COALESCE(vi.inversionista_id, p.inversionista_id) = ?")
      params.append(inv_id)

    where_sql = " AND ".join(where)

    resumen_rows = conn.execute(
        f"""
        SELECT COALESCE(vi.inversionista_id, p.inversionista_id) AS inv_id,
               COALESCE(vi.inversionista_nombre, inv.nombre, 'Sin inversionista') AS inv_nombre,
               inv.documento, inv.telefono,
               COUNT(vi.id) AS cantidad_items,
               COUNT(DISTINCT vi.transaccion_id) AS cantidad_ventas,
               COALESCE(SUM(vi.unidades), 0) AS unidades_vendidas,
               COALESCE(SUM(vi.costo_inversion), 0) AS costo_inversion,
               COALESCE(SUM(vi.flete), 0) AS flete,
               COALESCE(SUM(vi.ganancia_inversionista), 0) AS ganancia
        FROM venta_items vi
        JOIN transacciones t ON t.id = vi.transaccion_id
        LEFT JOIN productos p ON p.id = vi.producto_id
        LEFT JOIN inversionistas inv ON inv.id = COALESCE(vi.inversionista_id, p.inversionista_id)
        WHERE {where_sql}
        GROUP BY COALESCE(vi.inversionista_id, p.inversionista_id),
                 COALESCE(vi.inversionista_nombre, inv.nombre, 'Sin inversionista')
        ORDER BY inv_nombre COLLATE NOCASE
        """,
        params,
    ).fetchall()

    detalle_rows = conn.execute(
        f"""
        SELECT t.fecha_dia AS fecha, t.fecha_hora AS fecha_hora, t.id AS transaccion_id,
               t.cliente, vi.producto_nombre AS producto,
               COALESCE(vi.presentacion_nombre, 'Unidad') AS presentacion,
               vi.unidades,
               COALESCE(vi.inversionista_id, p.inversionista_id) AS inv_id,
               COALESCE(vi.inversionista_nombre, inv.nombre, 'Sin inversionista') AS inv_nombre,
               COALESCE(vi.costo_inversion, 0) AS costo_inversion,
               COALESCE(vi.flete, 0) AS flete,
               COALESCE(vi.ganancia_inversionista, 0) AS ganancia
        FROM venta_items vi
        JOIN transacciones t ON t.id = vi.transaccion_id
        LEFT JOIN productos p ON p.id = vi.producto_id
        LEFT JOIN inversionistas inv ON inv.id = COALESCE(vi.inversionista_id, p.inversionista_id)
        WHERE {where_sql}
        ORDER BY t.fecha_dia DESC, t.rowid DESC, vi.id ASC
        """,
        params,
    ).fetchall()

    resumen = []
    for r in resumen_rows:
      costo = round(float(r["costo_inversion"] or 0), 2)
      flete = round(float(r["flete"] or 0), 2)
      gan = round(float(r["ganancia"] or 0), 2)
      resumen.append({
          "id": r["inv_id"] or "",
          "nombre": r["inv_nombre"],
          "documento": r["documento"] or "",
          "telefono": r["telefono"] or "",
          "cantidadItems": int(r["cantidad_items"] or 0),
          "cantidadVentas": int(r["cantidad_ventas"] or 0),
          "unidadesVendidas": int(r["unidades_vendidas"] or 0),
          "costoInversion": costo,
          "flete": flete,
          "ganancia": gan,
          "totalPagar": gan,
      })

    detalle = []
    for r in detalle_rows:
      costo = round(float(r["costo_inversion"] or 0), 2)
      flete = round(float(r["flete"] or 0), 2)
      gan = round(float(r["ganancia"] or 0), 2)
      detalle.append({
          "fecha": r["fecha"],
          "fechaHora": r["fecha_hora"],
          "transaccionId": r["transaccion_id"],
          "cliente": r["cliente"],
          "producto": r["producto"],
          "presentacion": r["presentacion"],
          "unidades": int(r["unidades"] or 0),
          "inversionistaId": r["inv_id"] or "",
          "inversionista": r["inv_nombre"],
          "costoInversion": costo,
          "flete": flete,
          "ganancia": gan,
          "total": gan,
      })

    tot_costo = round(sum(x["costoInversion"] for x in resumen), 2)
    tot_flete = round(sum(x["flete"] for x in resumen), 2)
    tot_ganancia = round(sum(x["ganancia"] for x in resumen), 2)
    tot_pagar = tot_ganancia
    tot_unidades = sum(x["unidadesVendidas"] for x in resumen)

    return {
        "inicio": inicio,
        "fin": fin,
        "invId": inv_id,
        "resumenInversionistas": resumen,
        "totales": {
            "unidadesVendidas": tot_unidades,
            "costoInversion": tot_costo,
            "flete": tot_flete,
            "ganancia": tot_ganancia,
            "totalPagar": tot_pagar,
        },
        "detalle": detalle,
    }
  finally:
    conn.close()


@api_pagos_inv_bp.route("/api/pagos-inversionistas", methods=["GET"])
def consultar_pagos_inversionistas():
  inicio, fin = _rangos(request)
  inv_id = (request.args.get("inv_id") or "").strip()
  if inicio > fin:
    return jsonify({"error": "La fecha inicial no puede ser mayor que la fecha final."}), 400
  return jsonify(_consultar_pagos_inversionistas(inicio, fin, inv_id))


@api_pagos_inv_bp.route("/api/desprendible-inversionista", methods=["GET"])
def desprendible_inversionista():
  inicio, fin = _rangos(request)
  inv_id = (request.args.get("inv_id") or "").strip()
  if not inv_id:
    return jsonify({"error": "Seleccione un inversionista específico para generar el desprendible."}), 400
  if inicio > fin:
    return jsonify({"error": "La fecha inicial no puede ser mayor que la fecha final."}), 400

  conn = get_db_connection()
  inv = conn.execute("SELECT id, nombre, documento, telefono FROM inversionistas WHERE id = ?", (inv_id,)).fetchone()
  conn.close()
  if not inv:
    return jsonify({"error": "No se encontró el inversionista seleccionado."}), 404

  datos = _consultar_pagos_inversionistas(inicio, fin, inv_id)
  ingresos = datos["detalle"]
  totales = datos["totales"]

  return jsonify({
      "empresa": "Keratinas e Hidrataciones by Erika",
      "generado": datetime.now().strftime("%Y-%m-%d %H:%M"),
      "inicio": inicio,
      "fin": fin,
      "inversionista": {
          "id": inv["id"],
          "nombre": inv["nombre"],
          "documento": inv["documento"] or "",
          "telefono": inv["telefono"] or "",
      },
      "cantidadItems": len(ingresos),
      "unidadesTotales": totales["unidadesVendidas"],
      "ingresos": ingresos,
      "totalCostoInversion": totales["costoInversion"],
      "totalFlete": totales["flete"],
      "totalGanancia": totales["ganancia"],
      "totalPagar": totales["totalPagar"],
  })


@api_pagos_inv_bp.route("/api/exportar-pagos-inversionistas-excel", methods=["GET"])
def exportar_pagos_inversionistas_excel():
  inicio, fin = _rangos(request)
  inv_id = (request.args.get("inv_id") or "").strip()
  if inicio > fin:
    return jsonify({"error": "La fecha inicial no puede ser mayor que la fecha final."}), 400

  datos = _consultar_pagos_inversionistas(inicio, fin, inv_id)

  resumen_df = pd.DataFrame(
      [{
          "Inversionista": r["nombre"],
          "Documento": r["documento"],
          "Ventas": r["cantidadVentas"],
          "Unidades": r["unidadesVendidas"],
          "Costo_Base": r["costoInversion"],
          "Fletes": r["flete"],
          "Ganancia": r["ganancia"],
          "Total_Liquidar": r["totalPagar"],
      } for r in datos["resumenInversionistas"]],
      columns=["Inversionista", "Documento", "Ventas", "Unidades", "Costo_Base", "Fletes", "Ganancia", "Total_Liquidar"],
  )

  detalle_df = pd.DataFrame(
      [{
          "Fecha": d["fechaHora"],
          "Cliente": d["cliente"],
          "Producto": d["producto"],
          "Presentacion": d["presentacion"],
          "Unidades": d["unidades"],
          "Inversionista": d["inversionista"],
          "Costo_Base": d["costoInversion"],
          "Flete": d["flete"],
          "Ganancia": d["ganancia"],
          "Total": d["total"],
      } for d in reversed(datos["detalle"])],
      columns=["Fecha", "Cliente", "Producto", "Presentacion", "Unidades", "Inversionista", "Costo_Base", "Flete", "Ganancia", "Total"],
  )

  output = io.BytesIO()
  with pd.ExcelWriter(output, engine="openpyxl") as writer:
    resumen_df.to_excel(writer, index=False, sheet_name="Resumen")
    detalle_df.to_excel(writer, index=False, sheet_name="Detalle")
  output.seek(0)

  filename = f"pagos_inversionistas_{inicio}_{fin}.xlsx"
  return send_file(
      output,
      mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      as_attachment=True,
      download_name=filename,
  )
