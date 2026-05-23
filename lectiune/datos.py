# ---------------------------------------------------------------------------
# Modelo de datos de una lección
# ---------------------------------------------------------------------------
import tkinter as tk

from .estructura import DiaConfig, DIA_CONFIGS_DEFAULT, DIAS_ORDEN


class DatosLeccion:
    def __init__(self):
        self.titulo_estudio = tk.StringVar()

        # Sábado
        self.versiculo = tk.StringVar()
        self.referencia = tk.StringVar()
        self.texto_sabado = tk.StringVar()

        # Domingo a Jueves
        self.dias_semana: dict[str, dict[str, tk.StringVar]] = {}
        for dia in ("Domingo", "Lunes", "Martes", "Miercoles", "Jueves"):
            self.dias_semana[dia] = {
                "titulo": tk.StringVar(),
                "texto1": tk.StringVar(),
                "texto2": tk.StringVar(),
                "conclusion": tk.StringVar(),
            }

        # Viernes
        self.texto_viernes = tk.StringVar()
        self.preguntas = [tk.StringVar() for _ in range(5)]

        # Preguntas dinámicas de la lección (legacy — kept for backward compat,
        # no longer surfaced in section 4 UI)
        self.num_preguntas_leccion = tk.IntVar(value=0)
        self.preguntas_leccion: list[tk.StringVar] = []

        # Referencias de versículos bíblicos (legacy — kept for backward compat,
        # no longer surfaced in section 4 UI)
        self.num_versiculos_leccion = tk.IntVar(value=0)
        self.versiculos_leccion: list[dict[str, tk.StringVar]] = []

        # Campos dinámicos cuando hay un plan activo (tag_name -> StringVar)
        self.campos_plan: dict[str, tk.StringVar] = {}

        # Bible search data per texto tag associated with a pregunta/conclusion
        # bloque. Key: tag name (e.g. "textoDomingo2"). Value: dict with
        # 'libro', 'capitulo', 'rango', 'texto' StringVars.
        self.textos_biblicos: dict[str, dict[str, tk.StringVar]] = {}

        # Per-day content structure config (drives formulario + generation)
        self.dia_configs: dict[str, DiaConfig] = {
            d: DiaConfig(**DIA_CONFIGS_DEFAULT[d].to_dict())
            for d in DIAS_ORDEN
        }

    def to_dict(self) -> dict:
        data: dict = {
            "titulo_estudio": self.titulo_estudio.get(),
            "versiculo": self.versiculo.get(),
            "referencia": self.referencia.get(),
            "texto_sabado": self.texto_sabado.get(),
            "texto_viernes": self.texto_viernes.get(),
            "preguntas": [p.get() for p in self.preguntas],
            "dias_semana": {
                dia: {k: v.get() for k, v in campos.items()}
                for dia, campos in self.dias_semana.items()
            },
            "num_preguntas_leccion": self.num_preguntas_leccion.get(),
            "preguntas_leccion": [p.get() for p in self.preguntas_leccion],
            "num_versiculos_leccion": self.num_versiculos_leccion.get(),
            "versiculos_leccion": [
                {k: v[k].get() for k in ('libro', 'capitulo', 'rango', 'texto')}
                for v in self.versiculos_leccion
            ],
            "campos_plan": {k: v.get() for k, v in self.campos_plan.items()},
            "textos_biblicos": {
                tag: {k: v[k].get() for k in ('libro', 'capitulo', 'rango', 'texto')}
                for tag, v in self.textos_biblicos.items()
            },
            "dia_configs": {d: cfg.to_dict() for d, cfg in self.dia_configs.items()},
        }
        return data

    def from_dict(self, data: dict) -> None:
        self.titulo_estudio.set(data.get("titulo_estudio", ""))
        self.versiculo.set(data.get("versiculo", ""))
        self.referencia.set(data.get("referencia", ""))
        self.texto_sabado.set(data.get("texto_sabado", ""))
        self.texto_viernes.set(data.get("texto_viernes", ""))

        for i, p in enumerate(self.preguntas):
            preguntas_data = data.get("preguntas", [])
            if i < len(preguntas_data):
                p.set(preguntas_data[i])

        dias_data = data.get("dias_semana", {})
        for dia, campos in self.dias_semana.items():
            dia_info = dias_data.get(dia, {})
            for k, v in campos.items():
                v.set(dia_info.get(k, ""))

        # Preguntas dinámicas
        num_preg = data.get("num_preguntas_leccion", 0)
        self.num_preguntas_leccion.set(num_preg)
        self.preguntas_leccion = [
            tk.StringVar(value=txt) for txt in data.get("preguntas_leccion", [])
        ]
        while len(self.preguntas_leccion) < num_preg:
            self.preguntas_leccion.append(tk.StringVar())

        # Versículos bíblicos
        num_vers = data.get("num_versiculos_leccion", 0)
        self.num_versiculos_leccion.set(num_vers)
        self.versiculos_leccion = [
            {k: tk.StringVar(value=v_data.get(k, ""))
             for k in ('libro', 'capitulo', 'rango', 'texto')}
            for v_data in data.get("versiculos_leccion", [])
        ]
        while len(self.versiculos_leccion) < num_vers:
            self.versiculos_leccion.append(
                {k: tk.StringVar() for k in ('libro', 'capitulo', 'rango', 'texto')}
            )

        self.campos_plan = {
            k: tk.StringVar(value=v)
            for k, v in data.get("campos_plan", {}).items()
        }

        self.textos_biblicos = {
            tag: {k: tk.StringVar(value=v_data.get(k, ""))
                  for k in ('libro', 'capitulo', 'rango', 'texto')}
            for tag, v_data in data.get("textos_biblicos", {}).items()
        }

        # dia_configs — restore from saved data; fall back to defaults for missing days
        saved_cfgs = data.get("dia_configs", {})
        self.dia_configs = {}
        for d in DIAS_ORDEN:
            if d in saved_cfgs:
                self.dia_configs[d] = DiaConfig.from_dict(saved_cfgs[d])
            else:
                self.dia_configs[d] = DiaConfig(**DIA_CONFIGS_DEFAULT[d].to_dict())
