from __future__ import annotations

import json
from dataclasses import dataclass, field

DIAS_ORDEN = ["Sabado", "Domingo", "Lunes", "Martes", "Miercoles", "Jueves", "Viernes"]

DIAS_LABEL = {
    "Sabado":    "Sábado",
    "Domingo":   "Domingo",
    "Lunes":     "Lunes",
    "Martes":    "Martes",
    "Miercoles": "Miércoles",
    "Jueves":    "Jueves",
    "Viernes":   "Viernes",
}

# Tags used in the per-lesson header (encabezado) — always present in Studiu template
TAGS_ENCABEZADO = [
    "tituloLeccion", "trimestre", "anio", "numeroLeccion",
    "fechaLeccion", "fechaLeccionTotal", "tituloEstudio",
    "fechaSabado", "fechaDomingo", "fechaLunes", "fechaMartes",
    "fechaMiercoles", "fechaJueves", "fechaViernes",
]

# Tags for the Lectiune (portada/cover) template
TAGS_LECTIUNE = [
    "tituloLeccion", "trimestre", "anio",
    "fechaInicioTrimestre", "fechaFinTrimestre",
]

# Suggested tags per day — used as defaults and as "available" pool in the UI
TAGS_SUGERIDOS: dict[str, list[str]] = {
    "Sabado": [
        "versiculoLeccion", "referencia", "textoSabado",
    ],
    "Domingo": [
        "tituloDomingo", "textoDomingo1", "textoDomingo2", "conclusionDomingo",
    ],
    "Lunes": [
        "tituloLunes", "textoLunes1", "textoLunes2", "conclusionLunes",
    ],
    "Martes": [
        "tituloMartes", "textoMartes1", "textoMartes2", "conclusionMartes",
    ],
    "Miercoles": [
        "tituloMiercoles", "textoMiercoles1", "textoMiercoles2", "conclusionMiercoles",
    ],
    "Jueves": [
        "tituloJueves", "textoJueves1", "textoJueves2", "conclusionJueves",
    ],
    "Viernes": [
        "tituloViernes", "textoViernes",
        "preguntaDiaria1", "preguntaDiaria2", "preguntaDiaria3",
        "preguntaDiaria4", "preguntaDiaria5",
    ],
}

_ETIQUETAS_FIJAS: dict[str, str] = {
    "tituloLeccion":       "Título de la Lección",
    "trimestre":           "Trimestre",
    "anio":                "Año",
    "numeroLeccion":       "N.º de Lección",
    "fechaLeccion":        "Fecha inicio semana",
    "fechaLeccionTotal":   "Rango de fechas",
    "tituloEstudio":       "Título del Estudio",
    "versiculoLeccion":    "Versículo de memoria",
    "referencia":          "Referencia bíblica",
    "fechaInicioTrimestre": "Fecha inicio trimestre",
    "fechaFinTrimestre":   "Fecha fin trimestre",
    **{f"fecha{d}": f"Fecha {DIAS_LABEL[d]}" for d in DIAS_ORDEN},
}


@dataclass
class PlanDia:
    """Ordered list of tags for one day of the week."""
    dia: str
    tags_ordenados: list[str] = field(default_factory=list)

    def tags(self) -> list[str]:
        return list(self.tags_ordenados)

    def etiqueta_tag(self, tag: str) -> str:
        if tag in _ETIQUETAS_FIJAS:
            return _ETIQUETAS_FIJAS[tag]
        dia_label = DIAS_LABEL.get(self.dia, self.dia)
        if tag.startswith("titulo"):
            return f"Título — {dia_label}"
        if tag.startswith("conclusion"):
            return f"Conclusión — {dia_label}"
        if tag.startswith(f"texto{self.dia}"):
            suffix = tag[len(f"texto{self.dia}"):]
            return f"Texto{(' ' + suffix) if suffix else ''} — {dia_label}"
        if tag.startswith("preguntaDiaria"):
            return f"Pregunta Diaria {tag[len('preguntaDiaria'):]}"
        return tag

    def to_dict(self) -> dict:
        return {"dia": self.dia, "tags_ordenados": self.tags_ordenados}

    @classmethod
    def from_dict(cls, d: dict) -> PlanDia:
        return cls(dia=d["dia"], tags_ordenados=d.get("tags_ordenados", []))


@dataclass
class PlanTrimestre:
    """Template structure plan for an entire quarter."""
    num_lecciones: int = 13
    tags_lectiune: list[str] = field(default_factory=lambda: list(TAGS_LECTIUNE))
    dias: list[PlanDia] = field(default_factory=list)

    def tags_por_leccion(self) -> list[str]:
        result: list[str] = []
        for dia in self.dias:
            result.extend(dia.tags())
        return result

    def get_dia(self, dia: str) -> PlanDia | None:
        for d in self.dias:
            if d.dia == dia:
                return d
        return None

    def to_dict(self) -> dict:
        return {
            "num_lecciones": self.num_lecciones,
            "tags_lectiune": self.tags_lectiune,
            "dias": [d.to_dict() for d in self.dias],
        }

    @classmethod
    def from_dict(cls, d: dict) -> PlanTrimestre:
        return cls(
            num_lecciones=d.get("num_lecciones", 13),
            tags_lectiune=d.get("tags_lectiune", list(TAGS_LECTIUNE)),
            dias=[PlanDia.from_dict(x) for x in d.get("dias", [])],
        )

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), ensure_ascii=False, indent=2)

    @classmethod
    def from_json(cls, s: str) -> PlanTrimestre:
        return cls.from_dict(json.loads(s))


# ---------------------------------------------------------------------------
# Per-lesson, per-day content structure
# ---------------------------------------------------------------------------

@dataclass
class DiaConfig:
    """
    Content structure for ONE day of ONE specific lesson.

    Drives both the formulario (what fields to show) and the generation
    (which tags to replace).  The :meth:`tags` method returns the ordered
    tag list that matches the legacy naming convention used by the studiu
    .docx templates.

    If ``tag_order`` is non-empty it is used as the canonical tag list
    (preserving custom ordering set in the UI).  Otherwise the order is
    auto-generated from the boolean / count fields.
    """
    tiene_titulo:     bool = True
    tiene_versiculo:  bool = False   # Sábado only
    tiene_referencia: bool = False   # Sábado only
    num_parrafos:     int  = 2
    num_preguntas:    int  = 0
    tiene_conclusion: bool = True
    tag_order:        list = field(default_factory=list)  # explicit user-defined order
    # Ordered content blocks for non-Sábado/Viernes days.
    # Each entry: {"tipo": "pregunta"|"conclusion", "num_textos": int}
    # When non-empty, drives tag generation instead of num_parrafos/num_preguntas.
    bloques:          list = field(default_factory=list)

    def _default_tags(self, dia: str) -> list[str]:
        """Auto-generate tag list from boolean / count fields (no custom order)."""
        result: list[str] = []
        if self.tiene_titulo:
            result.append(f"titulo{dia}")
        if self.tiene_versiculo:
            result.append("versiculoLeccion")
        if self.tiene_referencia:
            result.append("referencia")

        if self.bloques:
            preg_idx = 1
            txt_idx  = 1
            for bloque in self.bloques:
                tipo  = bloque["tipo"]
                num_t = int(bloque.get("num_textos", 0))
                if tipo == "texto":
                    # Standalone paragraph — consumes one text slot, no sub-texts
                    result.append(f"texto{dia}{txt_idx}")
                    txt_idx += 1
                elif tipo == "pregunta":
                    tag = (f"preguntaDiaria{preg_idx}" if dia == "Viernes"
                           else f"pregunta{dia}{preg_idx}")
                    result.append(tag)
                    preg_idx += 1
                    for _ in range(num_t):
                        result.append(f"texto{dia}{txt_idx}")
                        txt_idx += 1
                elif tipo == "conclusion":
                    result.append(f"conclusion{dia}")
                    for _ in range(num_t):
                        result.append(f"texto{dia}{txt_idx}")
                        txt_idx += 1
            # Viernes: fixed daily questions appended after all bloques content
            if dia == "Viernes" and self.num_preguntas > 0:
                for i in range(1, self.num_preguntas + 1):
                    result.append(f"preguntaDiaria{i}")
        else:
            for i in range(1, self.num_parrafos + 1):
                result.append(f"texto{dia}{i}")
            if self.tiene_conclusion:
                result.append(f"conclusion{dia}")
            for i in range(1, self.num_preguntas + 1):
                if dia == "Viernes":
                    result.append(f"preguntaDiaria{i}")
                else:
                    result.append(f"pregunta{dia}{i}")
        return result

    def tags(self, dia: str) -> list[str]:
        """Return the ordered tag name list for *dia* with this config.

        Returns ``tag_order`` if it has been set by the user; otherwise
        falls back to :meth:`_default_tags`.
        """
        if self.tag_order:
            return list(self.tag_order)
        return self._default_tags(dia)

    def etiqueta_tag(self, tag: str, dia: str) -> str:
        """Human-readable label for a tag generated by this config."""
        dia_label = DIAS_LABEL.get(dia, dia)
        if tag == "versiculoLeccion":
            return "Versículo de memoria"
        if tag == "referencia":
            return "Referencia bíblica"
        if tag == f"titulo{dia}":
            return f"Título — {dia_label}"
        if tag == f"conclusion{dia}":
            return f"Conclusión — {dia_label}"
        if tag.startswith(f"texto{dia}"):
            suffix = tag[len(f"texto{dia}"):]
            return f"Texto{(' ' + suffix) if suffix else ''} — {dia_label}"
        if tag.startswith("preguntaDiaria"):
            return f"Pregunta Diaria {tag[len('preguntaDiaria'):]}"
        if tag.startswith(f"pregunta{dia}"):
            return f"Pregunta {tag[len(f'pregunta{dia}'):]} — {dia_label}"
        return tag

    def to_dict(self) -> dict:
        return {
            "tiene_titulo":     self.tiene_titulo,
            "tiene_versiculo":  self.tiene_versiculo,
            "tiene_referencia": self.tiene_referencia,
            "num_parrafos":     self.num_parrafos,
            "num_preguntas":    self.num_preguntas,
            "tiene_conclusion": self.tiene_conclusion,
            "tag_order":        list(self.tag_order),
            "bloques":          [dict(b) for b in self.bloques],
        }

    @classmethod
    def from_dict(cls, d: dict) -> "DiaConfig":
        fields = cls.__dataclass_fields__
        kwargs = {k: d[k] for k in fields if k in d}
        # tag_order stored as list; ensure it is a list (not None)
        if "tag_order" in kwargs and not isinstance(kwargs["tag_order"], list):
            kwargs["tag_order"] = []
        return cls(**kwargs)


# Default configs — match the existing TAGS_SUGERIDOS structure
DIA_CONFIGS_DEFAULT: dict[str, "DiaConfig"] = {
    "Sabado":    DiaConfig(tiene_titulo=False, tiene_versiculo=True,
                           tiene_referencia=True, num_parrafos=1,
                           num_preguntas=0, tiene_conclusion=False),
    # Domingo – Jueves: la estructura cambia en cada lección, así que arrancan
    # sin bloques de contenido (se definen en el editor de la sección 3).
    "Domingo":   DiaConfig(tiene_titulo=True,  tiene_versiculo=False,
                           tiene_referencia=False, num_parrafos=0,
                           num_preguntas=0, tiene_conclusion=False),
    "Lunes":     DiaConfig(tiene_titulo=True,  tiene_versiculo=False,
                           tiene_referencia=False, num_parrafos=0,
                           num_preguntas=0, tiene_conclusion=False),
    "Martes":    DiaConfig(tiene_titulo=True,  tiene_versiculo=False,
                           tiene_referencia=False, num_parrafos=0,
                           num_preguntas=0, tiene_conclusion=False),
    "Miercoles": DiaConfig(tiene_titulo=True,  tiene_versiculo=False,
                           tiene_referencia=False, num_parrafos=0,
                           num_preguntas=0, tiene_conclusion=False),
    "Jueves":    DiaConfig(tiene_titulo=True,  tiene_versiculo=False,
                           tiene_referencia=False, num_parrafos=0,
                           num_preguntas=0, tiene_conclusion=False),
    "Viernes":   DiaConfig(tiene_titulo=True,  tiene_versiculo=False,
                           tiene_referencia=False, num_parrafos=1,
                           num_preguntas=5, tiene_conclusion=False),
}


# ---------------------------------------------------------------------------
# Versionado de la estructura guardada en los proyectos .json
# ---------------------------------------------------------------------------

# 1 → estructura original (el viernes no tenía título)
# 2 → el viernes admite <tituloViernes>
VERSION_ESTRUCTURA = 2


def migrar_dia_configs(dia_configs: dict, version: int) -> bool:
    """Adapta las configuraciones de un proyecto antiguo a la versión actual.

    Devuelve True si hubo que modificar algo.
    """
    cambiado = False

    if version < 2:
        cfg = dia_configs.get("Viernes")
        if cfg is not None:
            if not cfg.tiene_titulo:
                cfg.tiene_titulo = True
                cambiado = True
            if cfg.tag_order and "tituloViernes" not in cfg.tag_order:
                cfg.tag_order.insert(0, "tituloViernes")
                cambiado = True

    return cambiado


def plan_default(num_lecciones: int = 13) -> PlanTrimestre:
    """Default plan matching the existing fixed Studiu tag structure."""
    dias = [PlanDia(d, list(TAGS_SUGERIDOS[d])) for d in DIAS_ORDEN]
    return PlanTrimestre(
        num_lecciones=num_lecciones,
        tags_lectiune=list(TAGS_LECTIUNE),
        dias=dias,
    )


def build_reps_desde_plan(plan: PlanTrimestre, lec_dict: dict) -> dict:
    """Build tag→value replacements dict from plan + campos_plan data."""
    campos = lec_dict.get("campos_plan", {})
    reps: dict = {}
    for plan_dia in plan.dias:
        for tag in plan_dia.tags():
            reps[f"<{tag}>"] = campos.get(tag, "")
    return reps
